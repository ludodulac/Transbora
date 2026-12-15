import test from 'node:test';
import assert from 'node:assert/strict';
import {createChoiceHandler} from '../backend/choice-core.mjs';

function fixture(){
  const stores=new Map();
  function getStore(name){
    if(!stores.has(name))stores.set(name,new Map());
    const map=stores.get(name);
    return {
      get:async key=>structuredClone(map.get(key)??null),
      setJSON:async(key,value,{onlyIfNew=false}={})=>{
        if(onlyIfNew&&map.has(key))return {modified:false};
        map.set(key,structuredClone(value));return {modified:true};
      },
      delete:async key=>map.delete(key)
    };
  }
  const handle=createChoiceHandler({getStore,masterKey:()=>'',openDemo:()=>true,
    clock:()=>Date.parse('2026-10-19T14:00:00Z')});
  const event={title:'Concert Saint-Brieuc',destination:'Saint-Brieuc',
    startDate:'2026-11-29',startTime:'13:00',endDate:'2026-12-01',endTime:'09:00'};
  const people=[
    {id:'P-001',first:'Michel',last:'Delpech',departure:'Brest',
      options:{A:[{id:'a1',label:'Brest → Saint-Brieuc 10:00'},{id:'a3',label:'Brest → Saint-Brieuc 11:00'}],
        R:[{id:'r1',label:'Saint-Brieuc → Brest 08:00'}]}},
    {id:'P-002',first:'Gerard',last:'Manger',departure:'Paris',
      options:{A:[{id:'a2',label:'Paris → Saint-Brieuc 07:00'}],R:[]}}
  ];
  async function call(action,payload={}){
    const req=new Request('https://transbora-ludo.netlify.app/api/transbora',{
      method:'POST',headers:{origin:'https://transbora-ludo.netlify.app',
        'content-type':'application/json'},
      body:JSON.stringify({action,...payload})
    });
    const response=await handle(req);
    return {status:response.status,value:await response.json()};
  }
  return {call,event,people,stores};
}
const who=(links,personId)=>links.find(link=>link.personId===personId).token;
const credentials=({eventId,ownerKey})=>({eventId,ownerKey});
const submit=(x,token,personId,A,R)=>x.call('submit',{token,answers:[{personId,A,R}]});

test('both types stay active; reloads show shared replies and each submit updates only its traveler',async()=>{
  const x=fixture();
  const original=await x.call('create',{event:x.event,people:x.people,mode:'individual'});
  assert.equal(original.status,201);
  const individual=who(original.value.links,'P-001'),second=who(original.value.links,'P-002');
  const keys=credentials(original.value);
  assert.equal((await submit(x,individual,'P-001','a1','r1')).status,200);

  const added=await x.call('enable_mode',{...keys,mode:'group'});
  assert.equal(added.status,200);
  assert.deepEqual(credentials(added.value),keys);
  assert.deepEqual(added.value.modes,['individual','group']);
  assert.equal(added.value.links.length,3);
  assert.equal(who(added.value.links,'P-001'),individual);
  const group=who(added.value.links,'all');
  const groupPage=async()=> (await x.call('view',{token:group})).value;
  const individualPage=async token=> (await x.call('view',{token})).value;
  assert.equal((await groupPage()).mode,'group');
  assert.equal((await groupPage()).people[0].answer.A,'a1');
  assert.equal((await individualPage(individual)).mode,'individual');
  assert.equal((await individualPage(individual)).people.length,1);

  await submit(x,individual,'P-001','a3','r1');
  assert.equal((await groupPage()).people[0].answer.A,'a3');
  await submit(x,group,'P-002','a2');
  assert.equal((await individualPage(second)).people[0].answer.A,'a2');
  assert.equal((await individualPage(individual)).people[0].answer.A,'a3');
  await submit(x,group,'P-001','a1','r1');
  assert.equal((await individualPage(individual)).people[0].answer.A,'a1');
  assert.equal((await groupPage()).people[1].answer.A,'a2');
  const refused=await submit(x,individual,'P-002','NONE');
  assert.equal(refused.status,400);
  const status=(await x.call('status',keys)).value;
  assert.equal(status.people[1].answer.A,'a2');
  assert.equal(status.links.length,3);
  assert.equal([...x.stores.get('transbora-event-records').keys()].filter(k=>k.startsWith('e/')).length,1);
});

test('a group link created before the update stays active, and repeated or concurrent additions are stable',async()=>{
  const x=fixture(),created=await x.call('create',{event:x.event,people:x.people,mode:'group'});
  const keys=credentials(created.value),group=who(created.value.links,'all');
  // Simulate the legacy data without a mode on each link.
  const stored=x.stores.get('transbora-event-records').get('e/'+keys.eventId);
  delete stored.shareLinks[0].mode;
  const [first,second]=await Promise.all([
    x.call('enable_mode',{...keys,mode:'individual'}),
    x.call('enable_mode',{...keys,mode:'individual'})
  ]);
  assert.equal(first.status,200);
  assert.equal(second.status,200);
  assert.deepEqual(first.value.links,second.value.links);
  assert.equal(x.stores.get('transbora-private-links').size,3);
  const again=await x.call('switch_mode',{...keys,mode:'group'});
  assert.equal(again.value.unchanged,true);
  assert.equal(who(again.value.links,'all'),group);
  assert.equal((await x.call('view',{token:group})).value.mode,'group');
  assert.equal((await x.call('view',{token:who(second.value.links,'P-001')})).value.mode,'individual');
});

test('wrong organizer key cannot add links; removing the dossier revokes both link types',async()=>{
  const x=fixture(),created=await x.call('create',{event:x.event,people:x.people,mode:'group'});
  const keys=credentials(created.value);
  const denied=await x.call('enable_mode',{...keys,ownerKey:'invalid',mode:'individual'});
  assert.equal(denied.status,403);
  assert.equal((await x.call('enable_mode',{...keys,mode:'invalid'})).status,400);
  const active=await x.call('enable_mode',{...keys,mode:'individual'});
  const removed=await x.call('remove',keys);
  assert.equal(removed.status,200);
  for(const link of active.value.links)
    assert.equal((await x.call('view',{token:link.token})).status,404);
  assert.equal(x.stores.get('transbora-event-records').size,0);
});

test('a leftover token from a formerly revoked link remains invalid',async()=>{
  const x=fixture(),created=await x.call('create',{event:x.event,people:x.people,mode:'group'});
  const stale='stale-collective-token-example-012345';
  const eventId=created.value.eventId;
  const original=x.stores.get('transbora-private-links').get('t/'+who(created.value.links,'all'));
  x.stores.get('transbora-private-links').set('t/'+stale,{...original,token:stale,eventId,scope:'group'});
  assert.equal((await x.call('view',{token:stale})).status,410);
});
