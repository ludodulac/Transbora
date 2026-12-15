import {normalize} from './events-model.mjs';
import {workspaceApi} from './workspace-api.mjs';

export function eventTraveler(record){
 // Older profiles only store the full name. Preserve it without guessing the split.
 const separated=record.first&&record.last;
 return {first:separated?record.first:'',last:separated?record.last:record.name,
  departure:String(record.departure||'').trim().slice(0,140),outwardDate:'',returnDate:'',notes:''};
}

export function attachParticipantRegister({root,form,onAdd,onNotice}){
 const pick=id=>root.querySelector('#'+id);
 const status=pick('register-status'),panel=pick('register-selection'),select=pick('register-person');
 const search=pick('register-search'),cards=pick('register-cards'),add=pick('register-add');
 const create=form.querySelector('#create-participant');
 const cardInput=form.querySelector('#add-reduction-cards');
 let people=[],ready=false,generation=0;
 const selected=()=>select.value===''?null:people[Number(select.value)]||null;
 function sync(){
   const person=selected();
   add.disabled=!person;
   cards.textContent=person
     ? [person.reductionCards&&'Cartes : '+person.reductionCards,
        !person.departure&&'Départ à renseigner'].filter(Boolean).join(' · ')
     :'';
 }
 function render(){
   const query=normalize(search.value),doc=root.ownerDocument;
   const previous=select.value;
   select.replaceChildren(new doc.defaultView.Option('Sélectionner…',''));
   for(const [index,person] of people.entries()){
     if(!normalize(person.name+' '+(person.departure||'')).includes(query))continue;
     select.add(new doc.defaultView.Option(person.name+(person.departure?' · '+person.departure:''),String(index)));
   }
   if([...select.options].some(option=>option.value===previous))select.value=previous;
   sync();
 }
 async function refresh(){
   const request=++generation;
   ready=false;
   people=[];panel.hidden=true;select.replaceChildren();sync();
   status.textContent='Chargement du répertoire…';
   try{
     const response=await workspaceApi('list',{type:'person',view:'event-travel'});
     if(request!==generation)return;
     people=(response.items||[]).sort((a,b)=>a.name.localeCompare(b.name,'fr'));
     ready=true;
     status.textContent=people.length?'':'Aucun participant enregistré. Tu peux en créer un ci-dessous.';
     panel.hidden=!people.length;
     render();
   }catch(error){
     if(request!==generation)return;
     status.textContent=error.status===401?'Connecte-toi au répertoire privé pour retrouver tes participants.':error.message;
   }
 }
 root.addEventListener('toggle',()=>{if(root.open)void refresh();});
 search.addEventListener('input',render);
 select.addEventListener('change',sync);
 add.addEventListener('click',()=>{
   const p=selected();
   if(!p||!ready)return;
   const traveler=eventTraveler(p);
   if(traveler.departure.length<3){
     // Use the ordinary trip form without writing anything back to the profile.
     const first=form.querySelector('#add-first');
     first.value=traveler.first;
     first.required=Boolean(traveler.first);
     form.querySelector('#add-last').value=traveler.last;
     const from=form.querySelector('#add-from');
     from.value='';
     form.closest('details').open=true;
     from.focus();
     onNotice('Renseigne son départ avant de l’ajouter. Le répertoire ne sera pas modifié.');
     return;
   }
   if(onAdd(traveler)){
     status.textContent=p.name+' a été ajouté à cet événement.';
   }else{
     status.textContent='Ce participant n’a pas été ajouté. Vérifie la liste de l’événement.';
   }
 });
 return {async create(person){
   create.disabled=true;
   try{
     const name=person.first+' '+person.last;
     const {items}=await workspaceApi('list',{type:'person',view:'event-travel'});
     if((items||[]).some(p=>normalize(p.name)===normalize(name)&&normalize(p.departure)===normalize(person.departure))){
       throw Error('Une fiche existe déjà pour ce nom et ce départ. Choisis-la dans le répertoire.');
     }
     await workspaceApi('save',{type:'person',record:{name,first:person.first,last:person.last,
       departure:person.departure,reductionCards:cardInput.value.trim()}});
     if(root.open)void refresh();
   }catch(error){
     if(error.status===401){
       root.open=true;
       throw Error('Connecte-toi au répertoire privé pour créer une fiche réutilisable.');
     }
     throw error;
   }finally{create.disabled=false;}
 }};
}
