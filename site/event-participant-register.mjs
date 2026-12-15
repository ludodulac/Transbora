import {normalize} from './events-model.mjs';
import {PARTICIPANTS_KEY,listLocalParticipants,saveLocalParticipant} from './local-participants.mjs';

export function eventTraveler(record){
 // Older profiles only store the full name. Preserve it without guessing the split.
 const separated=record.first&&record.last;
 return {first:separated?record.first:'',last:separated?record.last:record.name,
  departure:String(record.departure||'').trim().slice(0,140),outwardDate:'',returnDate:'',notes:''};
}

export function attachParticipantRegister({root,form,onAdd}){
 const pick=id=>root.querySelector('#'+id);
 const status=pick('register-status'),panel=pick('register-selection'),select=pick('register-person');
 const search=pick('register-search'),cards=pick('register-cards'),add=pick('register-add');
 const cardInput=form.querySelector('#add-reduction-cards');
 let people=[];
 const selected=()=>people.find(person=>person.id===select.value)||null;
 function sync(){
   const person=selected();
   add.disabled=!person;
   cards.textContent=person?.reductionCards?'Cartes : '+person.reductionCards:'';
 }
 function render(){
   const query=normalize(search.value),doc=root.ownerDocument;
   const previous=select.value;
   select.replaceChildren(new doc.defaultView.Option('Sélectionner…',''));
   for(const person of people){
     if(!normalize(person.name+' '+(person.departure||'')).includes(query))continue;
     select.add(new doc.defaultView.Option(person.name+(person.departure?' · '+person.departure:''),person.id));
   }
   if([...select.options].some(option=>option.value===previous))select.value=previous;
   sync();
 }
 function refresh(){
   try{
     people=listLocalParticipants().sort((a,b)=>a.name.localeCompare(b.name,'fr'));
     status.textContent=people.length?'':'Aucun participant enregistré. Tu peux en créer un ci-dessous.';
   }catch(error){
     people=[];status.textContent=error.message;
   }
   panel.hidden=!people.length;render();
 }
 root.addEventListener('toggle',()=>{if(root.open)refresh();});
 root.ownerDocument.defaultView.addEventListener('pageshow',()=>{if(root.open)refresh();});
 root.ownerDocument.defaultView.addEventListener('storage',event=>{
   if(root.open&&(event.key===PARTICIPANTS_KEY||event.key===null))refresh();
 });
 search.addEventListener('input',render);
 select.addEventListener('change',sync);
 add.addEventListener('click',()=>{
   const p=selected();
   if(!p)return;
   if(onAdd(eventTraveler(p)))status.textContent=p.name+' a été ajouté à cet événement.';
   else status.textContent='Ce participant n’a pas été ajouté. Vérifie la liste de l’événement.';
 });
 return {create(person){
   saveLocalParticipant({...person,reductionCards:cardInput.value});
   if(root.open)refresh();
 }};
}
