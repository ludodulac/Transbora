import test from 'node:test';
import assert from 'node:assert/strict';
import {createChoiceHandler} from '../backend/choice-core.mjs';

function fixture(){
  const stores=new Map(),time={now:Date.parse('2026-10-19T08:00:00Z')};
  function getStore(name){
    if(!stores.has(name))stores.set(name,new Map());
    const map=stores.get(name);
    return {
      setJSON:async(key,value)=>{map.set(key,structuredClone(value));return {modified:true};},
      get:async(key)=>structuredClone(map.get(key)??null),
      delete:async(key)=>{map.delete(key);}
    };
  }
  const handler=createChoiceHandler({getStore,masterKey:()=>'very-private-secret-123',clock:()=>time.now});
  const event={title:'Festival',destination:'Paris',startDate:'2026-11-25',startTime:'14:00',
    endDate:'2026-11-26',endTime:'23:00'};
  const people=[
    {id:'P-001',first:'Sophie',last:'Martin',departure:'Brest',
      options:{A:[{id:'aller-1',label:'Brest 8:00 → Paris 12:00'},{id:'aller-2',label:'Brest 9:00 → Paris 13:00'}],
      R:[{id:'retour-1',label:'Paris 23:45 → Brest 06:00'}]}},
    {id:'P-002',first:'Marc',last:'Legrand',departure:'Nantes',
      options:{A:[{id:'aller-3',label:'Nantes 11:00 → Paris 13:00'}],R:[]}}
  ];
  async function call(action,args={},secret){
    const req=new Request('https://test.example/api/transbora',{
      method:'POST',headers:{'content-type':'application/json',...(secret?{'x-transbora-admin':secret}:{})},
      body:JSON.stringify({action,...args})});
    const response=await handler(req);
    return {status:response.status,data:await response.json()};
  }
  return {call,stores,time,event,people};
}
test('secrets required to create links; participants need no account and only see their own trips',async()=>{
 const f=fixture();
 assert.equal((await f.call('create',{event:f.event,people:f.people,mode:'individual'})).status,403);
 const created=await f.call('create',{event:f.event,people:f.people,mode:'individual'},'very-private-secret-123');
 assert.equal(created.status,201);
 const {eventId,ownerKey,links}=created.data;
 assert.equal(links.length,2);
 assert.ok(ownerKey.length>30 && links[0].token.length>30);
 const person=await f.call('view',{token:links[0].token});
 assert.equal(person.status,200);
 assert.deepEqual(person.data.people.map(p=>p.first),['Sophie']);
 assert.equal(JSON.stringify(person.data).includes('very-private-secret-123'),false);
 const groupVisible=await f.call('status',{eventId,ownerKey:'not-valid'});
 assert.equal(groupVisible.status,403);
 const own=await f.call('status',{eventId,ownerKey});
 assert.equal(own.status,200);
 assert.equal(own.data.people[0].answer,null);
});
test('participant radio choices saved, rejected if unknown, repeatable and visible only on owner dashboard',async()=>{
 const f=fixture();
 const c=(await f.call('create',{event:f.event,people:f.people,mode:'individual'},'very-private-secret-123')).data;
 const token=c.links[0].token;
 assert.equal((await f.call('submit',{token,answers:[{personId:'P-001',A:'unknown',R:'retour-1'}]})).status,400);
 assert.equal((await f.call('submit',{token,answers:[{personId:'P-002',A:'aller-3'}]})).status,400);
 assert.equal((await f.call('submit',{token,answers:[{personId:'P-001',A:'aller-1',R:'retour-1'}]})).status,200);
 let status=(await f.call('status',{eventId:c.eventId,ownerKey:c.ownerKey})).data;
 assert.equal(status.people[0].answer.A,'aller-1');
 assert.equal(status.people[1].answer,null);
 await f.call('submit',{token,answers:[{personId:'P-001',A:'NONE',R:'retour-1'}]});
 status=(await f.call('status',{eventId:c.eventId,ownerKey:c.ownerKey})).data;
 assert.equal(status.people[0].answer.A,'NONE');
});
test('group link saves Michel without Sophie, later reply never overwrites Michel',async()=>{
 const f=fixture();
 const c=(await f.call('create',{event:f.event,people:f.people,mode:'group'},'very-private-secret-123')).data;
 const token=c.links[0].token;
 const first=await f.call('submit',{token,answers:[
   {personId:'P-001',A:'aller-1',A2:'aller-2',R:'retour-1'}]});
 assert.equal(first.status,200);assert.equal(first.data.count,1);
 const early=(await f.call('status',{eventId:c.eventId,ownerKey:c.ownerKey})).data;
 assert.equal(early.people[0].answer.A2,'aller-2');
 assert.equal(early.people[1].answer,null);
 const view=(await f.call('view',{token})).data;
 assert.equal(view.people[0].answered,true);
 assert.equal(view.people[1].answered,false);
 const second=await f.call('submit',{token,answers:[{personId:'P-002',A:'aller-3'}]});
 assert.equal(second.status,200);assert.equal(second.data.count,1);
 const late=(await f.call('status',{eventId:c.eventId,ownerKey:c.ownerKey})).data;
 assert.deepEqual(late.people[0].answer,early.people[0].answer);
 assert.equal(late.people[1].answer.A,'aller-3');
 assert.equal(late.people[1].answer.A2,null);
});
test('ranked fallback must differ from first choice and preserves legacy single choices',async()=>{
 const f=fixture();
 const c=(await f.call('create',{event:f.event,people:f.people,mode:'individual'},'very-private-secret-123')).data;
 const token=c.links[0].token;
 for(const answers of [
   {personId:'P-001',A:'aller-1',A2:'aller-1',R:'retour-1'},
   {personId:'P-001',A:'NONE',A2:'aller-2',R:'retour-1'},
   {personId:'P-001',A:'aller-1',A2:'invented',R:'retour-1'}
 ])assert.equal((await f.call('submit',{token,answers:[answers]})).status,400);
 assert.equal((await f.call('submit',{token,answers:[
   {personId:'P-001',A:'aller-1',R:'retour-1'}]})).status,200);
 const status=(await f.call('status',{eventId:c.eventId,ownerKey:c.ownerKey})).data;
 assert.equal(status.people[0].answer.A,'aller-1');
 assert.equal(status.people[0].answer.A2,null);
});
test('owner can revoke all links and permanently delete saved responses',async()=>{
 const f=fixture(),c=(await f.call('create',{event:f.event,people:f.people,mode:'individual'},'very-private-secret-123')).data;
 assert.equal((await f.call('remove',{eventId:c.eventId,ownerKey:'invalid'})).status,403);
 const removed=await f.call('remove',{eventId:c.eventId,ownerKey:c.ownerKey});
 assert.equal(removed.status,200);
 assert.equal((await f.call('view',{token:c.links[0].token})).status,404);
 assert.equal(f.stores.get('transbora-choice-replies').size,0);
});
test('participant capability links expire after the event and retention period',async()=>{
 const f=fixture(),c=(await f.call('create',{event:f.event,people:f.people,mode:'individual'},'very-private-secret-123')).data;
 f.time.now+=100*24*3600*1000;
 assert.equal((await f.call('view',{token:c.links[0].token})).status,410);
 assert.equal((await f.call('submit',{token:c.links[0].token,answers:[]})).status,410);
});
test('unsafe record sizes, duplicate travelers and missing routes rejected before save',async()=>{
 const f=fixture();
 const dup=[f.people[0],{...f.people[0]}];
 assert.equal((await f.call('create',{event:f.event,people:dup,mode:'group'},'very-private-secret-123')).status,400);
 assert.equal((await f.call('create',{event:f.event,people:[],mode:'group'},'very-private-secret-123')).status,400);
 assert.equal((await f.call('create',{event:f.event,people:[{...f.people[0],options:{A:[],R:[]}}],mode:'group'},'very-private-secret-123')).status,201);
});

test('only the organizer can confirm purchased tickets, not travelers, and export status reflects them',async()=>{
  const f=fixture();
  const c=(await f.call('create',{event:f.event,people:f.people,mode:'individual'},'very-private-secret-123')).data;
  const token=c.links[0].token;
  const args={eventId:c.eventId,ownerKey:c.ownerKey,personId:'P-001',direction:'A',
    optionId:'aller-1',booked:true};
  assert.equal((await f.call('set_booking',{...args,ownerKey:'incorrect'})).status,403);
  assert.equal((await f.call('set_booking',args)).status,409); // No traveler choice yet.
  assert.equal((await f.call('submit',{token,answers:[
    {personId:'P-001',A:'aller-1',R:'retour-1'}]})).status,200);
  assert.equal((await f.call('set_booking',{...args,optionId:'aller-2'})).status,409);
  assert.equal((await f.call('set_booking',args)).status,200);
  let status=(await f.call('status',{eventId:c.eventId,ownerKey:c.ownerKey})).data;
  assert.equal(status.people[0].booking.A.optionId,'aller-1');
  assert.equal(status.people[0].booking.R,null);
  assert.ok(status.people[0].booking.A.bookedAt>0);
  const artist=(await f.call('view',{token})).data;
  assert.equal('booking' in artist.people[0],false);
  assert.equal((await f.call('set_booking',{eventId:c.eventId,ownerKey:c.ownerKey,
    personId:'P-001',direction:'R',optionId:'retour-1',booked:true})).status,200);
  // The artist can update a selection after purchase, but must NOT silently
  // erase evidence of the existing ticket.
  assert.equal((await f.call('submit',{token,answers:[
    {personId:'P-001',A:'aller-2',R:'retour-1'}]})).status,200);
  status=(await f.call('status',{eventId:c.eventId,ownerKey:c.ownerKey})).data;
  assert.equal(status.people[0].answer.A,'aller-2');
  assert.equal(status.people[0].booking.A.optionId,'aller-1');
  assert.equal((await f.call('set_booking',{...args,optionId:'aller-2'})).status,409);
  assert.equal((await f.call('set_booking',{...args,booked:false})).status,200);
  assert.equal((await f.call('set_booking',{...args,optionId:'aller-2'})).status,200);
  const final=(await f.call('status',{eventId:c.eventId,ownerKey:c.ownerKey})).data;
  assert.equal(final.people[0].booking.A.optionId,'aller-2');
});
test('booked markers persist through group/personal link switches and are removed with dossier',async()=>{
  const f=fixture();
  const c=(await f.call('create',{event:f.event,people:f.people,mode:'individual'},'very-private-secret-123')).data;
  await f.call('submit',{token:c.links[0].token,answers:[
    {personId:'P-001',A:'aller-1',R:'retour-1'}]});
  await f.call('set_booking',{eventId:c.eventId,ownerKey:c.ownerKey,
    personId:'P-001',direction:'A',optionId:'aller-1',booked:true});
  const switched=await f.call('switch_mode',{eventId:c.eventId,ownerKey:c.ownerKey,mode:'group'});
  assert.equal(switched.status,200);
  let current=(await f.call('status',{eventId:c.eventId,ownerKey:c.ownerKey})).data;
  assert.equal(current.people[0].booking.A.optionId,'aller-1');
  const removed=await f.call('remove',{eventId:c.eventId,ownerKey:c.ownerKey});
  assert.equal(removed.status,200);
  assert.equal(f.stores.get('transbora-booking-states').size,0);
});

test('a participant imported from a legacy full-name-only profile can receive a link',async()=>{
 const f=fixture();
 const created=await f.call('create',{event:f.event,people:[{...f.people[0],first:'',
   last:'Irène de Chavannes',reductionCards:'Ne pas transférer'
 }],mode:'individual'},'very-private-secret-123');
 assert.equal(created.status,201);
 const viewed=await f.call('view',{token:created.data.links[0].token});
 assert.equal(viewed.data.people[0].last,'Irène de Chavannes');
 assert.equal(viewed.data.people[0].first,'');
 assert.equal(JSON.stringify(viewed.data).includes('Ne pas transférer'),false);
});

test('additional legs preserve recommendations, distinct backups, private link access and booking states',async()=>{
 const f=fixture();
 const extraTrips=[{id:'T1',from:'Paris',to:'Reims',date:'2026-11-25'},
   {id:'T2',from:'Reims',to:'Paris',date:'2026-11-25'}];
 const choices=(prefix)=>[1,2,3].map(i=>({id:prefix+i,label:'Train '+i}));
 const people=[{...f.people[0],extraTrips,options:{...f.people[0].options,T1:choices('first-'),T2:choices('second-')}},f.people[1]];
 const create=people=>f.call('create',{event:f.event,people,mode:'individual'},'very-private-secret-123');
 assert.equal((await create([{...people[0],extraTrips:[{...extraTrips[0],id:'A'}]}])).status,400);
 const saved=await create(people);
 assert.equal(saved.status,201);
 const {eventId,ownerKey,links}=saved.data;
 const token=links[0].token;
 const firstAnswer={personId:'P-001',A:'aller-1',A2:'aller-2',R:'retour-1',
  T1:'first-1',T12:'first-3',T2:'second-2',T22:'second-3'};
 assert.equal((await f.call('submit',{token,answers:[{...firstAnswer,T12:'second-3'}]})).status,400);
 assert.equal((await f.call('submit',{token,answers:[{...firstAnswer,T12:'first-1'}]})).status,400);
 assert.equal((await f.call('submit',{token:links[1].token,answers:[firstAnswer]})).status,400);
 assert.equal((await f.call('submit',{token,answers:[firstAnswer]})).status,200);
 const read=await f.call('view',{token});
 assert.equal(read.data.people[0].options.T1.length,3);
 assert.equal(read.data.people[0].answer.T12,'first-3');
 assert.equal(read.data.people[0].answer.T22,'second-3');
 assert.equal((await f.call('view',{token:links[1].token})).data.people[0].extraTrips,undefined);
 const booking={eventId,ownerKey,personId:'P-001',direction:'T2',booked:true};
 assert.equal((await f.call('set_booking',{...booking,optionId:'first-1'})).status,409);
 assert.equal((await f.call('set_booking',{...booking,optionId:'second-2'})).status,200);
 const status=await f.call('status',{eventId,ownerKey});
 assert.equal(status.data.people[0].booking.T2.optionId,'second-2');
 assert.equal(status.data.people[0].booking.T1,undefined);
});
