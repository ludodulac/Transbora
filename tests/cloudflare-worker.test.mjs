import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {createStoreFactory,reserveSncfBudget} from '../cloudflare/d1-store.mjs';
import {createWorker} from '../cloudflare/worker.mjs';

const origin='https://preview.transbora.test';
const day='2026-12-10', now=()=>Date.parse(day+'T11:00:00Z');
const sql=readFileSync(new URL('../cloudflare/migrations/0001_blob_compatible.sql',import.meta.url),'utf8');

function fixture(){
  const db=new DatabaseSync(':memory:');
  db.exec(sql);
  const metrics={calls:0};
  const DB={prepare(sqlText){return {bind(...args){
    const query=db.prepare(sqlText);
    metrics.calls++;
    return {
      async run(){return {meta:query.run(...args)};},
      async all(){return {results:query.all(...args)};},
      async first(){return query.get(...args)??null;}
    };
  }};}};
  const RATE={async limit(){return {success:true};}};
  const env={DB,RATE_CHOICES:RATE,RATE_WORKSPACE:RATE,RATE_SNCF:RATE,
    TRANSBORA_CANONICAL_ORIGIN:origin,TRANSBORA_OPEN_DEMO:'1',
    TRANSBORA_WORKSPACE_SETUP_KEY:'fixture-setup-test-secret',TRANSBORA_MASTER_KEY:'fixture-admin',
    ASSETS:{fetch:async()=>new Response('static fixture',{headers:{'cache-control':'max-age=800'}})}};
  return {env,metrics,db};
}
function request(path,body,{host=origin,from=origin,method='POST',headers={}}={}){
  return new Request(host+path,{method,headers:{origin:from,
    'content-type':'application/json',...headers},body:method==='GET'?undefined:JSON.stringify(body)});
}
const choose='/api/transbora', office='/api/transbora-workspace', rail='/api/sncf/journeys';
const exampleEvent={title:'Répétition témoin',destination:'Rennes',startDate:day,
  endDate:day,startTime:'11:00',endTime:'17:00'};
const travelers=n=>Array.from({length:n},(_,i)=>({id:'person-'+i,first:'Nom fictif '+i,last:'Test',
  departure:'Brest',options:{A:[{id:'slot',label:'10 h'}]}}));
const dataOf=async response=>{assert(response.ok,JSON.stringify(await response.clone().json()));return response.json();};

test('D1 adapter preserves namespace/key/value and onlyIfNew atomically',async()=>{
  const {env}=fixture();
  const provider=createStoreFactory(env.DB);
  const store=provider('transbora-organizer-private-v1');
  const first={organizationId:'fixture',text:'accent é'};
  assert.deepEqual(await store.setJSON('event/fixture/id',first,{onlyIfNew:true}),{modified:true});
  assert.deepEqual(await store.setJSON('event/fixture/id',{text:'other'},{onlyIfNew:true}),{modified:false});
  assert.deepEqual(await store.get('event/fixture/id'),first);
  await store.setJSON('event/fixtureother/id',first);
  assert.deepEqual(await store.listJSON('event/fixture/'),[first]);
  assert.equal(await provider('transbora-private-links').get('event/fixture/id'),null);
  await assert.rejects(store.setJSON('oversize',{data:'x'.repeat(1_900_000)}),/oversized/);
});

test('legacy link tokens and owner digest survive D1 import; private pages are not cached',async()=>{
  const {env}=fixture();
  const byName=createStoreFactory(env.DB);
  const eventId='old-event',ownerKey='unchanged-owner-token',token='fixture_old_traveler_token_000';
  const person=travelers(1)[0],expiresAt=now()+3600000;
  const oldLink={token,eventId,scope:'individual',personIds:[person.id],expiresAt};
  await byName('transbora-event-records').setJSON('e/'+eventId,{
    id:eventId,ownerDigest:createHash('sha256').update(ownerKey).digest('hex'),
    event:exampleEvent,people:[person],mode:'individual',shareLinks:[{token}],expiresAt
  });
  await byName('transbora-private-links').setJSON('t/'+token,oldLink);
  const worker=createWorker({clock:now});
  const found=await worker.fetch(request('/.netlify/functions/transbora-api',{action:'view',token}),env);
  assert.equal((await dataOf(found)).people[0].id,person.id);
  assert.match(found.headers.get('cache-control'),/no-store/);
  const tracked=await dataOf(await worker.fetch(request(choose,{action:'status',eventId,ownerKey}),env));
  assert.equal(tracked.links[0].token,token);
  const p=await worker.fetch(request('/choix.html',null,{method:'GET'}),env);
  assert.equal(p.headers.get('referrer-policy'),'no-referrer');
  assert.match(p.headers.get('cache-control'),/no-store/);
  assert.equal((await worker.fetch(request('/api/unknown',null,{method:'GET'}),env)).status,404);
});

test('100 travelers can create, switch and respond below D1 Free per-invocation budget',async()=>{
  const {env,metrics}=fixture();
  const worker=createWorker({clock:now});
  const call=async(body)=>{
    metrics.calls=0;
    const r=await worker.fetch(request(choose,body),env);
    assert(metrics.calls<10,'expected bulk operations, observed '+metrics.calls);
    return dataOf(r);
  };
  const draft=await call({action:'create',event:exampleEvent,people:travelers(100),mode:'individual'});
  assert.equal(draft.links.length,100);
  const {eventId,ownerKey}=draft;
  const group=await call({action:'switch_mode',eventId,ownerKey,mode:'group'});
  const token=group.links[0].token;
  assert.equal((await worker.fetch(request(choose,{action:'view',token:draft.links[0].token}),env)).status,
    404);
  assert.equal((await call({action:'view',token})).people.length,100);
  assert.equal((await call({action:'submit',token,
    answers:travelers(100).map(p=>({personId:p.id,A:'slot'}))})).count,100);
  assert.equal((await call({action:'status',eventId,ownerKey})).people.at(-1).answer.A,'slot');
  assert.equal((await call({action:'remove',eventId,ownerKey})).removed,true);
});

test('workspace requires canonical origin, secrets, and native rate limiter',async()=>{
  const {env}=fixture();
  const worker=createWorker({clock:now});
  const bootstrap={action:'bootstrap',organizationName:'Bureau fictif',
    email:'staff@example.test',password:'test-password-long'};
  assert.equal((await worker.fetch(request(office,bootstrap,{host:'https://other.invalid'}),env)).status,403);
  const before=await worker.fetch(request(office,bootstrap),{...env,RATE_WORKSPACE:undefined});
  assert.equal(before.status,503);
  const throttled=await worker.fetch(request(office,bootstrap),{...env,RATE_WORKSPACE:{
    async limit(){return {success:false};}}});
  assert.equal(throttled.status,429);
  assert.equal(throttled.headers.get('retry-after'),'60');
  assert.equal((await worker.fetch(request(office,bootstrap,{from:'https://external.invalid'}),env)).status,403);
});

test('SNCF comparison consumes at most the configured outbound budget or makes no request',
  async()=>{
    const {env}=fixture();
    const seen=[];
    const clock=()=>Date.now();
    const worker=createWorker({clock,fetcher:async(url,params)=>{
      seen.push([String(url),params.headers.authorization]);
      if(url.pathname.endsWith('/places'))return Response.json({places:[{embedded_type:'stop_area',id:'stop',
        name:url.searchParams.get('q')}]});
      return Response.json({journeys:[]});
    }});
    const date=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Paris',year:'numeric',
      month:'2-digit',day:'2-digit'}).format(new Date());
    const args={from:'Brest',to:'Rennes',date,time:'11:00',direction:'R'};
    const ready=await dataOf(await worker.fetch(request(rail,null,{method:'GET'}),env));
    assert.deepEqual(ready,{service:'sncf',configured:false,ready:false});
    const railEnv={...env,SNCF_API_TOKEN:'fixture-token',TRANSBORA_SNCF_DAILY_REQUEST_LIMIT:'4'};
    assert.equal((await worker.fetch(request(rail,args,{from:'https://outside.test'}),railEnv)).status,403);
    assert.equal((await worker.fetch(request(rail,args),env)).status,503);
    assert.equal(seen.length,0);
    assert.equal((await worker.fetch(request(rail,args),railEnv)).status,200);
    assert.equal((await worker.fetch(request(rail,args),railEnv)).status,200,'cache hit');
    assert.equal(seen.length,3);
    assert(seen.every(([url,key])=>new URL(url).hostname==='api.sncf.com'&&key.startsWith('Basic ')));
    const limited=await worker.fetch(request(rail,{...args,time:'11:01'}),railEnv);
    assert.equal(limited.status,503);
    assert.equal((await limited.json()).code,'provider_budget_unavailable');
    assert.equal(seen.length,3);
    assert.equal(await reserveSncfBudget(env.DB,4,Date.now()+86400000),true,'new UTC day');
  });

test('organizer password, session, listing and logout work through unchanged workspace core',async()=>{
  const {env}=fixture();
  const worker=createWorker({clock:now});
  const email='worker-office@example.test', password='worker-test-password';
  const bootstrap=await worker.fetch(request(office,{action:'bootstrap',email,password,
    organizationName:'Transbora fictif',setupKey:'fixture-setup-test-secret'}),env);
  assert.equal(bootstrap.status,201,await bootstrap.text());
  const login=await worker.fetch(request(office,{action:'login',email,password}),env);
  assert.equal(login.status,200,await login.text());
  const signed=login.headers.get('set-cookie');
  assert.match(signed,/^__Host-transbora_staff=/);
  assert.match(signed,/HttpOnly; Secure; SameSite=Strict/);
  const headers={cookie:signed.split(';')[0]};
  const who=await dataOf(await worker.fetch(request(office,{action:'me'},{headers}),env));
  const workspace=createStoreFactory(env.DB)('transbora-organizer-private-v1');
  for(let offset=0;offset<1000;offset+=100)await workspace.setManyJSON(
    Array.from({length:100},(_,i)=>[`person/${who.organizationId}/fixture-${offset+i}`,
      {organizationId:who.organizationId,name:'Fiche fictive '+(offset+i)}]));
  const all=await dataOf(await worker.fetch(request(office,{action:'list',type:'person'},{headers}),env));
  assert.equal(all.items.length,1000);
  assert.equal((await worker.fetch(request(office,{action:'logout'},{headers}),env)).status,200);
  assert.equal((await worker.fetch(request(office,{action:'me'},{headers}),env)).status,401);
});

test('API bodies are bounded in bytes without relying on Content-Length',async()=>{
  const {env,metrics}=fixture();
  const worker=createWorker({clock:now});
  const response=await worker.fetch(request(office,{action:'login',extra:'é'.repeat(25000)}),env);
  assert.equal(response.status,413);
  assert.equal(metrics.calls,0);
});

test('private Durable Object KDF preserves a Netlify password digest and is required when configured',async()=>{
  const {env}=fixture();
  const worker=createWorker({clock:now});
  const email='legacy-office@example.test', password='legacy-test-password';
  const emailHash=createHash('sha256').update(email).digest('hex');
  const salt='cb'.repeat(24);
  const {scryptSync}=await import('node:crypto');
  const {deriveWorkspacePassword}=await import('../backend/workspace-password.mjs');
  const derived=scryptSync(password,Buffer.from(salt,'hex'),64,{N:16384,r:8,p:1,maxmem:64*1024*1024}).toString('hex');
  await createStoreFactory(env.DB)('transbora-organizer-private-v1').setJSON('user/'+emailHash,
    {email,role:'manager',organizationId:'legacy-org',password:{salt,derived}});
  const req=()=>request(office,{action:'login',email,password});
  const required={...env,TRANSBORA_REQUIRE_DURABLE_KDF:'1'};
  assert.equal((await worker.fetch(req(),required)).status,503);
  const calls=[];
  const withKdf={...required,PASSWORD_KDF:{getByName(name){
    return {async derive(p,s){calls.push(name);return deriveWorkspacePassword(p,s);}};
  }}};
  const logged=await worker.fetch(req(),withKdf);
  assert.equal(logged.status,200,await logged.text());
  assert.deepEqual(calls,['workspace-kdf-c']);
  assert(logged.headers.get('set-cookie'));
  assert.equal((await worker.fetch(request('/api/password-derive',{}),withKdf)).status,404);
});
