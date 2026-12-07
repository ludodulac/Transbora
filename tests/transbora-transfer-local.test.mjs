import test from 'node:test';
import assert from 'node:assert/strict';
import {HISTORY_KEY,registerHistory} from '../site/event-history.mjs';
import {DRAFT_KEY,saveDraft} from '../site/event-draft.mjs';
import {applyTransfer,captureLocal,previewTransfer} from '../site/transfer-local.mjs';

const mem=()=>{const m=new Map();return {getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)};};
const now=Date.now(),a='dossier-fictif-00000001',b='dossier-fictif-00000002',ownerKey='proprietaire-fictif-001';
function event(storage,id,title){
 registerHistory(storage,{eventId:id,ownerKey,event:{title,endDate:'2026-12-22'}},now);
}
test('cross-origin local transfer preserves original keys and existing destination records',()=>{
 const old=mem(),next=mem();event(old,a,'Ancien dossier');event(old,b,'Autre');
 event(next,a,'Nouvelle version');
 saveDraft(old,{fields:{'event-title':'Brouillon ancien'},participants:[]},now);
 const snapshot=captureLocal(old,now);
 const plan=previewTransfer(JSON.stringify(snapshot),next,now);
 assert.equal(plan.addCount,1);
 applyTransfer(next,plan);
 assert.equal(JSON.parse(next.getItem(HISTORY_KEY))[0].title,'Nouvelle version');
 assert.equal(JSON.parse(next.getItem(DRAFT_KEY)).fields['event-title'],'Brouillon ancien');
 assert.equal(captureLocal(next,now).history[1].ownerKey,ownerKey);
});
test('existing draft kept, invalid files rejected without changing local storage',()=>{
 const old=mem(),next=mem();
 saveDraft(old,{fields:{'event-title':'Ancien'},participants:[]},now);
 saveDraft(next,{fields:{'event-title':'Actuel'},participants:[]},now);
 const snapshot=captureLocal(old,now);
 const plan=previewTransfer(JSON.stringify(snapshot),next,now);
 assert.equal(plan.keptCurrentDraft,true);
 applyTransfer(next,plan);
 assert.equal(JSON.parse(next.getItem(DRAFT_KEY)).fields['event-title'],'Actuel');
 assert.throws(()=>previewTransfer(JSON.stringify({...snapshot,history:[{key:'invalid'}]}),next,now),/Historique invalide/);
});
