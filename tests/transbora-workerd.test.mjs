import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {demoSetupKey,preview} from '../scripts/preview-cloudflare.mjs';
import {inspectSnapshot,toJsonLines,fromJsonLines} from '../scripts/transbora-snapshot.mjs';

test('workerd: copied link and records survive, traveler submits and organizer signs in', {timeout:30000}, async()=>{
  const {local,db,origin}=await preview({port:18787,openDemo:false});
  try{
    async function call(path,body,cookie=''){
      const res=await fetch(origin+path,{
        method:'POST',headers:{origin,'content-type':'application/json',...(cookie?{cookie}:{})},
        body:JSON.stringify(body),
      });
      const raw=await res.text(); let value; try{value=JSON.parse(raw);}catch{throw new Error(path+' '+res.status+' '+raw.slice(0,600));}
      return {code:res.status,value,headers:res.headers,cookie:res.headers.get('set-cookie')?.split(';')[0]};
    }
    const now=new Date(),date=new Date(now.valueOf()+4*864e5).toISOString().slice(0,10);
    const traveler={id:'fixture-traveler',first:'Camille',last:'Exemple',departure:'Brest',options:{A:[{id:'slot',label:'10 h'}],R:[]}};
    const event={title:'Répétition fictive',destination:'Rennes',startDate:date,endDate:date,startTime:'11:00',endTime:'17:00'};
    const eventId='legacy-event-00000001',ownerKey='legacy-owner-00000001',token='legacy-traveler-00000001';
    const expiresAt=now.valueOf()+10*864e5;
    const records=[
      {namespace:'transbora-event-records',key:'e/'+eventId,payload:JSON.stringify({
        id:eventId,ownerDigest:createHash('sha256').update(ownerKey).digest('hex'),
        event,people:[traveler],mode:'individual',shareLinks:[{token}],expiresAt
      })},
      {namespace:'transbora-private-links',key:'t/'+token,payload:JSON.stringify({
        token,eventId,scope:'individual',personIds:[traveler.id],expiresAt
      })},
    ];
    const snapshot=fromJsonLines(toJsonLines(records));
    await db.batch(snapshot.records.map(r=>db.prepare(
      'INSERT INTO transbora_records(namespace,record_key,payload) VALUES(?,?,?)').bind(r.namespace,r.key,r.payload)));
    const copy=await db.prepare('SELECT namespace,record_key AS key,payload FROM transbora_records').all();
    assert.equal(inspectSnapshot(copy.results).sha256,snapshot.sha256);
    const originalAlias='/.netlify/functions/transbora-api',choose='/api/transbora';
    const view=await call(originalAlias,{action:'view',token});
    assert.equal(view.code,200,JSON.stringify(view.value));
    assert.equal(view.value.people[0].id,traveler.id);
    assert.match(view.headers.get('cache-control'),/no-store/);
    const selected=await call(choose,{action:'submit',token,answers:[{personId:traveler.id,A:'slot'}]});
    assert.equal(selected.code,200,JSON.stringify(selected.value));
    const status=await call(choose,{action:'status',eventId,ownerKey});
    assert.equal(status.value.people[0].answer.A,'slot');
    assert.equal((await call(choose,{action:'create',event,people:[traveler],mode:'individual'})).code,403);
    for(const p of ['/suivi.html','/choix.html','/organisation.html']){
      const res=await fetch(origin+p);
      assert.equal(res.status,200);
      assert.match(res.headers.get('cache-control'),/no-store/);
      assert.equal(res.headers.get('referrer-policy'),'no-referrer');
      assert.match(await res.text(),/<html/);
    }
    assert.equal((await fetch(origin+'/manifest.webmanifest')).status,200);

    const desk='/api/transbora-workspace',email='fixture-organizer@example.test',password='fictitious-local-passphrase';
    const boot=await call(desk,{action:'bootstrap',email,password,organizationName:'Bureau fictif',setupKey:demoSetupKey});
    assert.equal(boot.code,201,JSON.stringify(boot.value));
    const t=performance.now();
    const login=await call(desk,{action:'login',email,password});
    console.log('Elapsed organizer login (local wall time, not Free-plan CPU):',Math.round(performance.now()-t),'ms');
    assert.equal(login.code,200,JSON.stringify(login.value));
    assert.match(login.headers.get('set-cookie'),/Secure.*HttpOnly|HttpOnly.*Secure/);
    assert.equal((await call(desk,{action:'me'},login.cookie)).value.organizationName,'Bureau fictif');
    const fresh=await call(choose,{action:'create',event,people:[traveler],mode:'individual'},login.cookie);
    assert.equal(fresh.code,201,JSON.stringify(fresh.value));
    assert.equal((await call(choose,{action:'view',token:fresh.value.links[0].token})).code,200);
    const save=await call(desk,{action:'save',type:'person',record:{name:'Voyageuse fictive',departure:'Brest'}},login.cookie);
    assert.equal(save.code,200,JSON.stringify(save.value));
    assert.equal((await call(desk,{action:'list',type:'person'},login.cookie)).value.items.length,1);
    assert.equal((await call(desk,{action:'logout'},login.cookie)).code,200);
    assert.equal((await call(desk,{action:'me'},login.cookie)).code,401);
    const rail=await fetch(origin+'/api/sncf/journeys');
    assert.equal((await rail.json()).ready,false);
  }finally{await local.dispose();}
});
