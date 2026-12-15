import {attachRailCardPicker} from './rail-card-picker.mjs';
import {normalize} from './events-model.mjs';
import {PARTICIPANTS_KEY} from './local-participants.mjs';
import {directoryList,directorySave,directoryRemove,inPersonalSpace} from './personal-space.mjs';

const $=id=>document.getElementById(id);
const form=$('profile-form'),status=$('profile-status'),search=$('profile-search'),holder=$('profile-list');
attachRailCardPicker(form.querySelector('[data-rail-card-picker]'));
let editing='',generation=0;
const personal=inPersonalSpace();
if(personal)$('profile-scope').textContent='Tes fiches sont enregistrées dans ton espace personnel et accessibles avec la même adresse.';
const node=(tag,cls,text)=>{const el=document.createElement(tag);if(cls)el.className=cls;if(text)el.textContent=text;return el;};
function feedback(text='',error=false){
 status.textContent=text;status.classList.toggle('error-text',error);
}
function open(person){
 feedback();editing=person?.id||'';
 for(const key of ['first','last','departure','reductionCards'])form.elements[key].value=person?.[key]||'';
 form.hidden=false;$('new-profile').setAttribute('aria-expanded','true');form.elements.first.focus();
}
function close(){
 editing='';form.reset();form.hidden=true;$('new-profile').setAttribute('aria-expanded','false');
 $('new-profile').focus();
}
function button(label,act){
 const element=node('button','mini-button',label);element.type='button';element.onclick=act;return element;
}
async function render(){
 const request=++generation;
 let people;
 try{
  people=(await directoryList()).sort((a,b)=>a.name.localeCompare(b.name,'fr'));
  if(request!==generation)return;
 }catch(error){if(request===generation)feedback(error.message,true);return;}
 lastPeople=people;draw(people);
}
function draw(people){
 holder.replaceChildren();
 $('profile-search-label').hidden=!people.length;
 const query=normalize(search.value);
 const found=people.filter(p=>normalize(p.name+' '+p.departure).includes(query));
 if(!found.length)holder.append(node('p','muted',people.length?'Aucun résultat.':'Aucun participant enregistré.'));
 for(const person of found){
  const row=node('article','person-chip profile-row'),text=node('div','person-copy');
  text.append(node('strong',null,person.name),node('span','muted',person.departure));
  if(person.reductionCards)text.append(node('span',null,'Cartes : '+person.reductionCards));
  const actions=node('div','profile-actions');
  const edit=button('Modifier',()=>open(person));
  edit.setAttribute('aria-label','Modifier '+person.name);
  const remove=button('Supprimer',async()=>{
   if(!confirm('Supprimer la fiche de '+person.name+' du répertoire ? Les événements existants sont conservés.'))return;
   try{
    await directoryRemove(person.id);
    if(editing===person.id)close();
    await render();feedback('Fiche supprimée.');
   }catch(error){feedback(error.message,true);}
  });
  remove.setAttribute('aria-label','Supprimer '+person.name);
  actions.append(edit,remove);row.append(text,actions);holder.append(row);
 }
}
$('new-profile').onclick=()=>open();
$('new-profile').disabled=false;
$('cancel-profile').onclick=()=>{close();feedback();};
// Search filters the current snapshot; it never sends private search text to the server.
let lastPeople=[];
search.oninput=()=>draw(lastPeople);

form.addEventListener('submit',async event=>{
 event.preventDefault();
 const submit=form.querySelector('button[type="submit"]');
 if(submit.disabled)return;
 submit.disabled=true;
 try{
  await directorySave({id:editing,...Object.fromEntries(new FormData(form))});
  search.value='';close();await render();feedback(personal?'Fiche enregistrée dans ton espace personnel.':'Fiche enregistrée dans ce navigateur.');
 }catch(error){feedback(error.message,true);}
 finally{submit.disabled=false;}
});
window.addEventListener('storage',event=>{if(event.key===PARTICIPANTS_KEY||event.key===null)render();});
window.addEventListener('pageshow',render);
render();
