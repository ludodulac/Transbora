import test from 'node:test';
import assert from 'node:assert/strict';
import {createChoiceHandler} from '../backend/choice-core.mjs';

const origin='https://test.transbora.example';
function testHost(){
 const db=new Map();
 function getStore(name){
  if(!db.has(name))db.set(name,new Map());
  const map=db.get(name);
  return {get:async k=>structuredClone(map.get(k)??null),delete:async k=>map.delete(k),
   setJSON:async(k,v)=>{map.set(k,structuredClone(v));return {modified:true}},
   list:async({prefix})=>({blobs:[...map.keys()].filter(key=>key.startsWith(prefix)).map(key=>({key}))})};
 }
 const handler=createChoiceHandler({getStore,masterKey:()=>null,openDemo:()=>true});
 async function call(action,params={},headers={}){
  const r=await handler(new Request(origin+'/api/transbora',{method:'POST',
    headers:{origin,'content-type':'application/json',...headers},body:JSON.stringify({action,...params})}));
  return {status:r.status,...await r.json()};
 }
 return {call,db};
}
test('a personal address makes the same records available in a second browser, without public access',async()=>{
 const {call,db}=testHost();
 assert.equal((await call('personal_create',{}, {origin:'https://external.test'})).status,403);
 assert.equal((await call('personal_people')).status,403);
 const {token}=await call('personal_create'),other=(await call('personal_create')).token;
 assert.match(token,/^[\w-]{43}$/);
 assert.notEqual(token,other);
 assert.equal([...db.get('transbora-personal-spaces').keys()].some(key=>key.includes(token)),false);
 const p=(await call('personal_save_person',{token,person:{first:'Célia',last:'Exemple',
  departure:'Brest',reductionCards:'Carte Avantage',email:'ne-pas-conserver@example.org'}})).person;
 const remote=await call('personal_people',{token});
 assert.equal(remote.people[0].name,'Célia Exemple');
 assert.equal(remote.people[0].reductionCards,'Carte Avantage');
 assert.equal(remote.people[0].email,undefined);
 assert.deepEqual((await call('personal_people',{token:other})).people,[]);
 assert.equal((await call('personal_save_person',{token:other,person:{...p,last:'Intrus'}})).status,404);
 await call('personal_remove_person',{token:other,id:p.id});
 assert.equal((await call('personal_people',{token})).people.length,1);
 assert.equal((await call('personal_people',{token}, {origin:'https://external.test'})).status,403);
 assert.equal((await call('personal_people',{token}, {'sec-fetch-site':'cross-site'})).status,403);
});
test('indexing a published event requires the owner link; traveller links stay scoped',async()=>{
 const {call}=testHost();
 const {token}=await call('personal_create'),other=(await call('personal_create')).token;
 const record=await call('create',{mode:'individual',event:{title:'Festival',destination:'Rennes',
  startDate:'2026-12-29',endDate:'2026-12-29',startTime:'10:00',endTime:'17:00'},
  people:[{id:'P-001',first:'Célia',last:'Exemple',departure:'Brest',options:{A:[],R:[]}}]});
 assert.equal(record.status,201);
 const {eventId,ownerKey}=record,link=record.links[0].token;
 assert.equal((await call('personal_add_event',{token,eventId,ownerKey:link})).status,403);
 assert.equal((await call('personal_add_event',{token,eventId,ownerKey})).status,200);
 assert.equal((await call('personal_events',{token})).events[0].eventId,eventId);
 assert.deepEqual((await call('personal_events',{token:other})).events,[]);
 assert.equal((await call('view',{token:link})).people[0].first,'Célia');
 assert.equal((await call('personal_events',{token:link})).status,403);
});
