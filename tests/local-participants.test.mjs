import test from 'node:test';
import assert from 'node:assert/strict';
import {PARTICIPANTS_KEY,listLocalParticipants,saveLocalParticipant,removeLocalParticipant} from '../site/local-participants.mjs';
function browser(){
 const items=new Map();
 return {getItem:k=>items.get(k)??null,setItem:(k,v)=>items.set(k,v)};
}

test('reusable participant cards persist only in the same browser and preserve other storage',()=>{
 const firstBrowser=browser(),secondBrowser=browser();
 firstBrowser.setItem('test-event-draft','intact');
 const card=saveLocalParticipant({first:'Irène',last:'Exemple',departure:'Brest',reductionCards:'Carte Avantage',
   email:'ignored@example.org',contact:'unused'},firstBrowser);
 assert.equal(listLocalParticipants(firstBrowser)[0].name,'Irène Exemple');
 assert.deepEqual(listLocalParticipants(secondBrowser),[]);
 assert.doesNotMatch(firstBrowser.getItem(PARTICIPANTS_KEY),/ignored|unused/);
 assert.throws(()=>saveLocalParticipant({...card,id:undefined,first:'irene'},firstBrowser),/existe déjà/);
 saveLocalParticipant({...card,departure:'Rennes',reductionCards:'Carte Liberté'},firstBrowser);
 assert.equal(listLocalParticipants(firstBrowser)[0].departure,'Rennes');
 assert.equal(listLocalParticipants(firstBrowser)[0].id,card.id);
 assert.equal(removeLocalParticipant(card.id,firstBrowser),true);
 assert.equal(removeLocalParticipant(card.id,firstBrowser),false);
 assert.deepEqual(listLocalParticipants(firstBrowser),[]);
 assert.equal(firstBrowser.getItem('test-event-draft'),'intact');
});

test('refused or unreadable local storage cannot be silently replaced',()=>{
 const device=browser();
 device.setItem(PARTICIPANTS_KEY,'unreadable');
 const card={first:'Paul',last:'Exemple',departure:'Dijon'};
 assert.throws(()=>saveLocalParticipant(card,device),/n’a pas pu être lu/);
 assert.equal(device.getItem(PARTICIPANTS_KEY),'unreadable');
 assert.throws(()=>saveLocalParticipant(card,{getItem:()=>null,setItem:()=>{throw Error('quota')}}),
  /n’a pas pu enregistrer/);
});
