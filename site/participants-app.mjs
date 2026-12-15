import {normalize} from './events-model.mjs';
import {PARTICIPANTS_KEY,listLocalParticipants,saveLocalParticipant,removeLocalParticipant} from './local-participants.mjs';

const $=id=>document.getElementById(id);
const form=$('profile-form'),status=$('profile-status'),search=$('profile-search'),holder=$('profile-list');
let editing='';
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
function render(){
 holder.replaceChildren();
 let people;
 try{people=listLocalParticipants().sort((a,b)=>a.name.localeCompare(b.name,'fr'));}
 catch(error){feedback(error.message,true);return;}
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
  const remove=button('Supprimer',()=>{
   if(!confirm('Supprimer la fiche de '+person.name+' de ce navigateur ? Les événements existants sont conservés.'))return;
   try{
    removeLocalParticipant(person.id);
    if(editing===person.id)close();
    render();feedback('Fiche supprimée.');
   }catch(error){feedback(error.message,true);}
  });
  remove.setAttribute('aria-label','Supprimer '+person.name);
  actions.append(edit,remove);row.append(text,actions);holder.append(row);
 }
}
$('new-profile').onclick=()=>open();
$('cancel-profile').onclick=()=>{close();feedback();};
search.oninput=render;
form.addEventListener('submit',event=>{
 event.preventDefault();
 try{
  saveLocalParticipant({id:editing,...Object.fromEntries(new FormData(form))});
  search.value='';close();render();feedback('Fiche enregistrée dans ce navigateur.');
 }catch(error){feedback(error.message,true);}
});
window.addEventListener('storage',event=>{if(event.key===PARTICIPANTS_KEY||event.key===null)render();});
window.addEventListener('pageshow',render);
render();
