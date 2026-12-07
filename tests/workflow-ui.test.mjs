import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {JSDOM} from 'jsdom';
import {linkMessage,travelState} from '../site/workflow-ui.mjs';
import {HISTORY_KEY,parseOwnerLink} from '../site/event-history.mjs';

const origin='https://transbora-test.example';
const eventId='event_capability_123456789';
const ownerKey='private_owner_12345678901';

test('distinguishes to-buy, unresolved, refused, chosen and changed-after-purchase',()=>{
 const options={A:[{id:'one'}],R:[{id:'two'}]};
 assert.equal(travelState({options}).state,'pending');
 assert.deepEqual(travelState({options,answer:{A:'one',R:'NONE'}}),{
  state:'review',label:'À vérifier',pending:0,review:1,toBuy:1,tickets:0,total:2,answers:2,changed:false,rank:0
 });
 const oldChoice=travelState({options,answer:{A:'one',R:'two'},booking:{A:{optionId:'old'}}});
 assert.equal(oldChoice.changed,true);
 assert.equal(oldChoice.state,'review');
 assert.equal(travelState({options:{A:[],R:[]},onsite:{A:true}}).state,'onsite');
});

test('legacy Netlify origin is parsed locally; similar hosts and credentials are rejected',()=>{
 const path='/suivi.html#event='+eventId+'&key='+ownerKey;
 assert.deepEqual(parseOwnerLink('https://transbora-ludo.netlify.app'+path,origin),{eventId,ownerKey});
 assert.equal(parseOwnerLink('https://transbora-ludo.netlify.app.evil.invalid'+path,origin),null);
 assert.equal(parseOwnerLink('https://login@transbora-ludo.netlify.app'+path,origin),null);
 assert.doesNotMatch(linkMessage({title:'Festival',first:'Sophie',url:'https://test.example/choix.html#t=one'}),/suivi|key=|private_owner/);
});

test('organizer ranks next work, opens correct traveler, copies their own token and leaves options folded',async()=>{
 const dom=new JSDOM(readFileSync(new URL('../site/suivi.html',import.meta.url),'utf8'),{
  url:origin+'/suivi.html#event='+eventId+'&key='+ownerKey,pretendToBeVisual:true
 });
 const {window}=dom,{document}=window;
 globalThis.window=window;globalThis.document=document;globalThis.location=window.location;
 globalThis.history=window.history;globalThis.localStorage=window.localStorage;
 const copied=[];
 Object.defineProperty(globalThis,'navigator',{configurable:true,value:{clipboard:{
  writeText:async text=>{copied.push(text);}
 }}});
 const options={A:[{id:'one',label:'Brest → Nantes 10:00'}],R:[]};
 globalThis.fetch=async (url,{body})=>{
  assert.equal(url,'/api/transbora');
  assert.equal(JSON.parse(body).action,'status');
  return {ok:true,json:async()=>({
   event:{title:'Festival',destination:'Nantes',startDate:'2028-01-02',endDate:'2028-01-02'},
   mode:'individual',links:[
    {personId:'P1',label:'Sophie Martin',token:'choice-one'},
    {personId:'P2',label:'Sophie Martin',token:'choice-two'}],
   people:[
    {id:'P1',first:'Sophie',last:'Martin',departure:'Brest',options},
    {id:'P2',first:'Sophie',last:'Martin',departure:'Brest',options,answer:{A:'one'}}]
  })};
 };
 await import('../site/suivi-app.mjs');
 await new Promise(resolve=>setTimeout(resolve,35));
 assert.match(document.getElementById('work-progress').textContent,/1\/2/);
 assert.match(document.getElementById('next-work').textContent,/Réserver le trajet de Sophie/);
 const cards=document.querySelectorAll('.person-follow-up');
 assert.equal(cards[0].dataset.personId,'P2');
 assert.equal(cards[0].open,false);
 document.getElementById('next-work-button').click();
 assert.equal(cards[0].open,true);
 assert.equal(cards[1].open,false);
 cards[1].querySelector('button').click();
 [...cards[1].querySelectorAll('button')].find(x=>x.textContent.includes('relance')).click();
 await Promise.resolve();
 assert.equal(copied.length,2);
 for(const text of copied){
  assert.match(text,/choix\.html#t=choice-one/);
  assert.doesNotMatch(text,/choice-two|private_owner/);
 }
 assert.equal(document.getElementById('share-settings').open,false);
 window.close();
});

test('history places active dossiers above completed history without deleting anything',async()=>{
 const dom=new JSDOM(readFileSync(new URL('../site/mes-evenements.html',import.meta.url),'utf8'),{
  url:origin+'/mes-evenements.html'
 });
 const {window}=dom;
 globalThis.window=window;globalThis.document=window.document;globalThis.location=window.location;
 globalThis.sessionStorage=window.sessionStorage;globalThis.localStorage=window.localStorage;
 const records=[
  {eventId,ownerKey,title:'Futur',startDate:'2999-01-01',endDate:'2999-01-02'},
  {eventId:eventId+'2',ownerKey,title:'Passé',startDate:'2020-01-01',endDate:'2020-01-02'}
 ];
 window.localStorage.setItem(HISTORY_KEY,JSON.stringify(records));
 await import('../site/mes-evenements.mjs');
 assert.match(window.document.querySelector('.history-list>.history-card').textContent,/Futur/);
 assert.match(window.document.querySelector('.history-archived').textContent,/Terminés · 1.*Passé/);
 assert.equal(window.document.querySelector('.history-archived').open,false);
 assert.equal(window.localStorage.getItem(HISTORY_KEY),JSON.stringify(records));
 window.close();
});
