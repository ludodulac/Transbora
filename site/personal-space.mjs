import {api} from './native-choices.mjs';
import {listLocalParticipants,saveLocalParticipant,removeLocalParticipant} from './local-participants.mjs';

const ACTIVE='transbora_personal_link_v1';
const TOKEN=/^[\w-]{43}$/;
const currentURL=()=>new URL(globalThis.location.href);
let currentToken='';
try{currentToken=globalThis.sessionStorage?.getItem(ACTIVE)||'';}catch{/* Local mode still works. */}
if(!TOKEN.test(currentToken))currentToken='';
const entry=typeof globalThis.location?.href==='string'?
 new URLSearchParams(currentURL().hash.slice(1)).get('espace'):null;
if(entry!==null){
 currentToken=TOKEN.test(entry)?entry:'!';
 if(currentToken!=='!')try{sessionStorage.setItem(ACTIVE,currentToken);}catch{/* Link remains in this page. */}
}
export const inPersonalSpace=()=>Boolean(currentToken);
export function usePersonalLink(token){
 if(!TOKEN.test(token))throw Error('Adresse personnelle invalide.');
 // The token travels only in the URL fragment or POST body, never as a public query parameter.
 sessionStorage.setItem(ACTIVE,token);
 currentToken=token;
}
export function leavePersonalSpace(){
 currentToken='';try{sessionStorage.removeItem(ACTIVE);}catch{}
}
export function personalLink(){
 const url=new URL('./index.html',currentURL());url.hash='espace='+encodeURIComponent(currentToken);
 return url.href;
}
export async function startPersonalSpace(){
 const {token}=await api('personal_create');
 usePersonalLink(token);
 return personalLink();
}
export const verifyPersonalSpace=()=>api('personal_check',{token:currentToken});
export async function directoryList(){
 if(!inPersonalSpace())return listLocalParticipants();
 return (await api('personal_people',{token:currentToken})).people;
}
export async function directorySave(person){
 if(!inPersonalSpace())return saveLocalParticipant(person);
 return (await api('personal_save_person',{token:currentToken,person})).person;
}
export async function directoryRemove(id){
 if(!inPersonalSpace())return removeLocalParticipant(id);
 return api('personal_remove_person',{token:currentToken,id});
}
export async function personalHistory(){
 return (await api('personal_events',{token:currentToken})).events;
}
export function syncPersonalEvent(eventId,ownerKey){
 if(inPersonalSpace())return api('personal_add_event',{token:currentToken,eventId,ownerKey});
}
export function removePersonalEvent(eventId){
 if(inPersonalSpace())return api('personal_remove_event',{token:currentToken,eventId});
}
export function scopedStorage(storage=globalThis.localStorage){
 if(!inPersonalSpace())return storage;
 // Only draft/history keys are handled here; no cloud transfer of draft content.
 const scope=currentToken.slice(0,20);
 const key=name=>'transbora_scope_'+scope+':'+name;
 return {
  getItem:name=>storage.getItem(key(name)),
  setItem:(name,value)=>storage.setItem(key(name),value),
  removeItem:name=>storage.removeItem(key(name))
 };
}
