import {cleanExtraTrip,extraTripLabel,MAX_EXTRA_TRIPS} from './event-extra-trips.mjs';
import {enableDesktopEventTimes} from './event-time-input.mjs';

export function renderExtraTripEditor(doc,person,{eventPlace,eventDate,attachStationInput,desktop,onChange}){
 const node=(name,text)=>{const el=doc.createElement(name);if(text)el.textContent=text;return el;};
 const block=node('section');block.className='extra-trip-editor';
 const list=node('ul');list.className='extra-trip-list';
 const add=node('button','＋ Autre trajet pour cette personne');add.type='button';add.className='secondary';
 add.setAttribute('aria-label','Autre trajet pour '+[person.first,person.last].filter(Boolean).join(' '));
 add.setAttribute('aria-expanded','false');
 const form=node('form');form.className='extra-trip-form';form.hidden=true;
 const fields=node('div');fields.className='extra-trip-fields';
 const inputs={};
 for(const [name,title,type] of [
   ['from','Départ','text'],['to','Destination','text'],
   ['date','Date de départ','date'],['earliest','Départ à partir de','time'],
   ['arriveBy','Arrivée au plus tard (facultatif)','time']
 ]){
   const label=node('label',title),input=node('input');input.type=type;
   label.dataset.timeLabel=title;
   input.id='extra-'+person.id+'-'+name;
   input.required=name!=='arriveBy';
   if(type==='text'){input.maxLength=140;attachStationInput(input);}
   label.append(input);fields.append(label);inputs[name]=input;
 }
 enableDesktopEventTimes([inputs.earliest,inputs.arriveBy],desktop);
 const feedback=node('p');feedback.className='inline-feedback';feedback.setAttribute('role','status');
 const formError=node('p');formError.className='inline-feedback error-text';formError.setAttribute('role','alert');
 const actions=node('div');actions.className='extra-trip-actions';
 const save=node('button','Enregistrer ce trajet');save.type='submit';save.className='primary';
 const cancel=node('button','Annuler');cancel.type='button';cancel.className='secondary';
 actions.append(save,cancel);form.append(fields,formError,actions);block.append(list,add,form,feedback);
 let editing=-1;
 function show(index){
   editing=index;
   const last=person.extraTrips?.at(-1);
   const item=person.extraTrips?.[index]||{from:last?.to||eventPlace,to:'',date:last?.date||eventDate,earliest:'',arriveBy:''};
   for(const [key,input] of Object.entries(inputs))input.value=item[key]||'';
   formError.textContent='';feedback.textContent='';
   form.hidden=false;add.setAttribute('aria-expanded','true');inputs.from.focus();
 }
 function close(){
   form.hidden=true;add.setAttribute('aria-expanded','false');editing=-1;
   renderList();
   (add.disabled?list.querySelector('button'):add)?.focus();
 }
 function renderList(){
   const trips=person.extraTrips||[];
   list.replaceChildren();
   for(const [index,trip] of trips.entries()){
     const li=node('li');
     li.append(node('strong',extraTripLabel(trip,index)),node('span',
       trip.date.split('-').reverse().join('/')+' · départ dès '+trip.earliest+
       (trip.arriveBy?' · arrivée au plus tard '+trip.arriveBy:'')));
     const edit=node('button','Modifier');edit.className='mini-button';edit.type='button';
     edit.setAttribute('aria-label','Modifier le trajet supplémentaire '+(index+1));
     edit.addEventListener('click',()=>show(index));
     const remove=node('button','Retirer');remove.className='mini-button';remove.type='button';
     remove.setAttribute('aria-label','Retirer le trajet supplémentaire '+(index+1));
     remove.addEventListener('click',()=>{
       if(!doc.defaultView.confirm('Retirer ce trajet supplémentaire de cet événement ?'))return;
       trips.splice(index,1);close();onChange();feedback.textContent='Trajet retiré.';
     });
     const buttons=node('div');buttons.className='extra-trip-actions';buttons.append(edit,remove);li.append(buttons);list.append(li);
   }
   list.hidden=!trips.length;add.disabled=trips.length>=MAX_EXTRA_TRIPS;
 }
 add.addEventListener('click',()=>show(-1));cancel.addEventListener('click',close);
 form.addEventListener('submit',event=>{
   event.preventDefault();
   const trips=(person.extraTrips||=[]);
   if(editing<0&&trips.length>=MAX_EXTRA_TRIPS)return;
   try{
     const trip=cleanExtraTrip(Object.fromEntries(Object.entries(inputs).map(([name,input])=>[name,input.value])));
     if(editing<0)trips.push(trip);else trips[editing]=trip;
     close();onChange();feedback.textContent='Trajet enregistré pour cet événement.';
   }catch(error){formError.textContent=error.message;}
 });
 renderList();
 return block;
}
