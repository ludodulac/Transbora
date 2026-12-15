import {DRAFT_KEY,hasDraftWork,restoreDraft} from './event-draft.mjs';
import {scopedStorage} from './personal-space.mjs';

const links=[...document.querySelectorAll('[data-draft-resume]')];
const returns=[...document.querySelectorAll('[data-draft-return]')];
const destination='./events.html?resume=1';

function refreshDraftLinks(){
  let exists=false;
  try{exists=hasDraftWork(restoreDraft(scopedStorage(),undefined,{removeInvalid:false}));}catch{/* Unavailable browser storage. */}
  for(const link of links)link.hidden=!exists;
  for(const link of returns){
    link.href=exists?destination:'./events.html';
    link.textContent=exists?'← Reprendre le brouillon':'Événements';
  }
}
window.addEventListener('pageshow',refreshDraftLinks);
window.addEventListener('transbora:space-change',refreshDraftLinks);
window.addEventListener('storage',event=>{
  if(event.key===null||event.key.endsWith(DRAFT_KEY))refreshDraftLinks();
});
refreshDraftLinks();
