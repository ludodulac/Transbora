import {normalize,plain} from './events-model.mjs';

export const PARTICIPANTS_KEY='transbora_local_participants_v1';
const MAX_PARTICIPANTS=500;
const invalidStorage=()=>Error('Le répertoire de ce navigateur n’a pas pu être lu. Les fiches n’ont pas été effacées.');

export function listLocalParticipants(storage=globalThis.localStorage){
 let raw;
 try{raw=storage.getItem(PARTICIPANTS_KEY);}catch{throw invalidStorage();}
 if(raw===null)return [];
 let data;
 try{data=JSON.parse(raw);}catch{throw invalidStorage();}
 if(data?.version!==1||!Array.isArray(data.people)||data.people.some(p=>
   !p||typeof p.id!=='string'||!['first','last','departure','reductionCards'].every(key=>typeof p[key]==='string')))
   throw invalidStorage();
 return data.people.map(p=>({id:p.id,first:p.first,last:p.last,name:p.first+' '+p.last,
   departure:p.departure,reductionCards:p.reductionCards}));
}

function write(storage,people){
 const records=people.map(({id,first,last,departure,reductionCards})=>({id,first,last,departure,reductionCards}));
 try{storage.setItem(PARTICIPANTS_KEY,JSON.stringify({version:1,people:records}));}
 catch{throw Error('Ce navigateur n’a pas pu enregistrer les fiches. Vérifiez que le stockage du site est autorisé.');}
}

export function saveLocalParticipant(record,storage=globalThis.localStorage){
 const people=listLocalParticipants(storage);
 const id=typeof record.id==='string'?record.id:'';
 const first=plain(record.first).slice(0,90),last=plain(record.last).slice(0,100);
 const departure=plain(record.departure).slice(0,140),reductionCards=plain(record.reductionCards).slice(0,240);
 if(!first||!last||departure.length<3)throw Error('Indiquez le prénom, le nom et le lieu de départ habituel.');
 const existing=id?people.findIndex(p=>p.id===id):-1;
 if(id&&existing<0)throw Error('Cette fiche n’existe plus dans ce navigateur.');
 const key=p=>[normalize(p.first),normalize(p.last),normalize(p.departure)].join('|');
 if(people.some(p=>p.id!==id&&key(p)===key({first,last,departure})))
   throw Error('Une fiche existe déjà pour ce nom et ce départ.');
 if(!id&&people.length>=MAX_PARTICIPANTS)throw Error('Le répertoire contient déjà 500 fiches.');
 const saved={id:id||globalThis.crypto.randomUUID(),first,last,departure,reductionCards};
 if(existing<0)people.push(saved);else people[existing]=saved;
 write(storage,people);
 return saved;
}

export function removeLocalParticipant(id,storage=globalThis.localStorage){
 const people=listLocalParticipants(storage);
 if(!people.some(p=>p.id===id))return false;
 write(storage,people.filter(p=>p.id!==id));
 return true;
}
