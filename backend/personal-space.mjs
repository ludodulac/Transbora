import {randomBytes,randomUUID,createHash,timingSafeEqual} from 'node:crypto';
import {plain,normalize} from '../site/events-model.mjs';

const TOKEN=/^[\w-]{43}$/;
const ID=/^[A-Za-z0-9_-]{20,90}$/;
const PERSON_ID=/^[a-f0-9-]{36}$/;
const digest=value=>createHash('sha256').update(value).digest('hex');
const nameKey=p=>[normalize(p.first),normalize(p.last),normalize(p.departure)].join('|');
export const isPersonalAction=action=>typeof action==='string'&&action.startsWith('personal_');

/** A single-user workspace identified by an unguessable bearer link, not an account. */
export async function personalAction(request,body,{getStore,json,clock,allowCreate}){
 const fail=(error,status=400)=>json({error},status);
 const origin=request.headers.get('origin'),fetchSite=request.headers.get('sec-fetch-site');
 if(origin!==new URL(request.url).origin||(fetchSite&&!['same-origin','none'].includes(fetchSite)))
  return fail('Origine non autorisée.',403);
 const store=getStore('transbora-personal-spaces');
 if(body.action==='personal_create'){
  if(!allowCreate)return fail('La création d’espaces est désactivée.',403);
  const token=randomBytes(32).toString('base64url');
  await store.setJSON(digest(token)+'/space',{createdAt:clock()},{onlyIfNew:true});
  return json({token},201);
 }
 if(typeof body.token!=='string'||!TOKEN.test(body.token))return fail('Adresse personnelle invalide.',403);
 const base=digest(body.token)+'/';
 if(!await store.get(base+'space',{type:'json'}))return fail('Adresse personnelle inconnue.',404);
 const list=async type=>{
  const {blobs}=await store.list({prefix:base+type+'/'});
  if(blobs.length>500)throw Error('Personal space limit');
  return (await Promise.all(blobs.map(row=>store.get(row.key,{type:'json'})))).filter(Boolean);
 };
 if(body.action==='personal_check')return json({active:true});
 if(body.action==='personal_people')return json({people:await list('people')});
 if(body.action==='personal_events')return json({events:await list('events')});
 if(body.action==='personal_save_person'){
  const proposed=body.person;
  if(!proposed||!['first','last','departure'].every(key=>typeof proposed[key]==='string'))return fail('Fiche invalide.');
  const first=plain(proposed?.first).slice(0,90),last=plain(proposed?.last).slice(0,100);
  const departure=plain(proposed?.departure).slice(0,140);
  const reductionCards=plain(proposed?.reductionCards).slice(0,240);
  if(!first||!last||departure.length<3)return fail('Indiquez le prénom, le nom et le lieu de départ habituel.');
  const id=proposed?.id||randomUUID();
  if(typeof id!=='string'||!PERSON_ID.test(id))return fail('Fiche invalide.');
  const key=base+'people/'+id;
  if(proposed?.id&&!await store.get(key,{type:'json'}))return fail('Cette fiche n’existe plus dans cet espace.',404);
  const people=await list('people'),person={id,first,last,name:first+' '+last,departure,reductionCards};
  if(people.some(p=>p.id!==id&&nameKey(p)===nameKey(person)))return fail('Une fiche existe déjà pour ce nom et ce départ.',409);
  if(!proposed?.id&&people.length>=500)return fail('La limite de 500 fiches est atteinte.',409);
  await store.setJSON(key,person);
  return json({person});
 }
 if(body.action==='personal_remove_person'){
  if(typeof body.id!=='string'||!PERSON_ID.test(body.id))return fail('Fiche invalide.');
  await store.delete(base+'people/'+body.id);
  return json({removed:true});
 }
 if(body.action==='personal_add_event'){
  const {eventId,ownerKey}=body;
  if(typeof eventId!=='string'||typeof ownerKey!=='string'||!ID.test(eventId)||!ID.test(ownerKey))return fail('Lien de suivi invalide.');
  const record=await getStore('transbora-event-records').get('e/'+eventId,{type:'json'});
  if(!/^[a-f0-9]{64}$/.test(record?.ownerDigest||'')||
    !timingSafeEqual(Buffer.from(record.ownerDigest,'hex'),Buffer.from(digest(ownerKey),'hex')))
    return fail('Lien de suivi non reconnu.',403);
  const key=base+'events/'+eventId;
  const previous=await store.get(key,{type:'json'});
  if(!previous&&(await list('events')).length>=500)return fail('La limite de 500 dossiers est atteinte.',409);
  const {title,destination,startDate,endDate}=record.event;
  await store.setJSON(key,{eventId,ownerKey,title,destination,startDate,endDate,
   peopleCount:record.people.length,createdAt:previous?.createdAt||record.createdAt});
  return json({saved:true});
 }
 if(body.action==='personal_remove_event'){
  if(typeof body.eventId!=='string'||!ID.test(body.eventId))return fail('Dossier invalide.');
  await store.delete(base+'events/'+body.eventId);
  return json({removed:true});
 }
 return fail('Action inconnue.');
}
