/** An explicit, local-only browser transfer: never send this snapshot to an API. */
import {HISTORY_KEY,readHistory} from './event-history.mjs';
import {DRAFT_KEY,restoreDraft} from './event-draft.mjs';

export const transferFormat='transbora-browser-v1';
export const transferLimit=1_000_000;
const memory=items=>({getItem:k=>items[k]??null,removeItem(){}});

export function captureLocal(storage,now=Date.now()){
  const draftRaw=storage.getItem(DRAFT_KEY);
  return {format:transferFormat,history:readHistory(storage),
    draft:draftRaw&&restoreDraft(memory({[DRAFT_KEY]:draftRaw}),now)?JSON.parse(draftRaw):null};
}

export function previewTransfer(text,storage,now=Date.now()){
  if(new TextEncoder().encode(text).byteLength>transferLimit)throw new Error('Fichier trop volumineux.');
  const raw=JSON.parse(text);
  if(raw?.format!==transferFormat||!Array.isArray(raw.history)||raw.history.length>2000)
    throw new Error('Fichier Transbora non reconnu.');
  const safeHistory=readHistory(memory({[HISTORY_KEY]:JSON.stringify(raw.history)}));
  if(raw.history.length!==safeHistory.length)throw new Error('Historique invalide. Rien n’a été importé.');
  const current=captureLocal(storage,now);
  const known=new Set(current.history.map(x=>x.eventId));
  const add=[];
  for(const entry of safeHistory){
    if(known.has(entry.eventId))continue;
    known.add(entry.eventId);
    add.push(entry);
  }
  const draftIn=raw.draft&&restoreDraft(memory({[DRAFT_KEY]:JSON.stringify(raw.draft)}),now);
  const retainDraft=raw.draft&&draftIn&&!current.draft?raw.draft:null;
  return {history:[...current.history,...add],addCount:add.length,
    retainDraft,keptCurrentDraft:Boolean(current.draft&&draftIn),expired:Boolean(raw.draft&&!draftIn)};
}

export function applyTransfer(storage,plan){
  // If a real write fails (quota, browser mode), restore original local keys.
  const before=Object.fromEntries([HISTORY_KEY,DRAFT_KEY].map(k=>[k,storage.getItem(k)]));
  try{
    if(plan.addCount)storage.setItem(HISTORY_KEY,JSON.stringify(plan.history));
    if(plan.retainDraft)storage.setItem(DRAFT_KEY,JSON.stringify(plan.retainDraft));
  }catch(err){
    for(const [k,v] of Object.entries(before))try{v===null?storage.removeItem(k):storage.setItem(k,v);}catch{}
    throw err;
  }
}
