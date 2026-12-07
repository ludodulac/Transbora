import {eventBuckets} from './workflow-ui.mjs';
import {api} from './native-choices.mjs';
import {readHistory,registerHistory,parseOwnerLink,ownerUrl} from './event-history.mjs';

const $=id=>document.getElementById(id);
const node=(tag,cls,label)=>{
  const e=document.createElement(tag);
  if(cls)e.className=cls;
  if(label!==undefined)e.textContent=label;
  return e;
};
function notice(message,error=false){
  $('history-feedback').textContent=message;
  $('history-feedback').classList.toggle('error-text',error);
}
const date=d=>/^\d{4}-\d\d-\d\d$/.test(d||'')?
  d.slice(8,10)+'/'+d.slice(5,7)+'/'+d.slice(0,4):'';
function refreshList(){
  const data=readHistory(localStorage);
  const host=$('history-list');
  host.replaceChildren();
  if(!data.length){
    const empty=node('div','history-empty');
    empty.append(node('p',null,'Aucun événement enregistré sur cet appareil.'));
    const help=node('p',null,'Créez un événement ou ajoutez un ancien dossier avec son lien de suivi ci-dessous.');
    empty.append(help);host.append(empty);return;
  }
  // Compare calendar dates in the event timezone, independent of phone location.
  const {active,finished}=eventBuckets(data);
  function cardFor(item,done){
    const card=node('article','history-card');
    const heading=node('h2',null,item.title);
    const period=done?'Terminé':'Actif';
    const badge=node('span','history-badge',period);
    const info=node('p','history-details',(item.destination||'Lieu non précisé')+
      ' · '+date(item.startDate)+(item.endDate!==item.startDate?' au '+date(item.endDate):'')+
      (item.peopleCount?' · '+item.peopleCount+' voyageur(s)':''));
    // Distinct event IDs may legitimately have the same title and date.
    // Show the creation moment so identical "Festival moche" cards do not
    // look like accidental duplicate records. Never merge/delete by title.
    if(Number.isFinite(item.createdAt)&&item.createdAt>0){
      const created=new Intl.DateTimeFormat('fr-FR',{
        dateStyle:'short',timeStyle:'short',timeZone:'Europe/Paris'
      }).format(new Date(item.createdAt));
      card.append(node('p','history-created','Dossier créé le '+created));
    }
    const link=node('a','primary history-open','Ouvrir le dossier →');
    link.href=ownerUrl(item.eventId,item.ownerKey,location.href);
    card.append(heading,badge,info,link);
    return card;
  }
  host.append(node('h2','history-section-label','Actifs · '+active.length));
  if(!active.length)host.append(node('p','muted','Aucun événement actif.'));
  active.forEach(item=>host.append(cardFor(item,false)));
  if(finished.length){
    const archived=node('details','settings-fold history-archived');
    archived.append(node('summary',null,'Terminés · '+finished.length));
    const grid=node('div','history-list');
    finished.forEach(item=>grid.append(cardFor(item,true)));
    archived.append(grid);host.append(archived);
  }
}
async function addExisting(link){
  const keys=parseOwnerLink(link,location.origin);
  if(!keys)throw new Error('Ce lien de suivi est invalide. Utilisez le lien privé reçu lors de la création.');
  const report=await api('status',keys);
  if(!registerHistory(localStorage,{...keys,event:report.event,peopleCount:report.people.length}))
    throw new Error('Impossible de mémoriser le dossier sur cet appareil. Vérifiez votre espace de stockage.');
  notice('Dossier retrouvé : '+report.event.title+'.');
  refreshList();
}
$('history-import').addEventListener('submit',async e=>{
  e.preventDefault();
  const submit=$('history-import').querySelector('button');
  submit.disabled=true;
  try{await addExisting($('history-link').value.trim());$('history-link').value='';}
  catch(error){notice(error.message,true);}
  finally{submit.disabled=false;}
});
refreshList();
// Earlier releases saved only one private URL in the current browser session.
let old='';
try{old=sessionStorage.getItem('transbora_last_dashboard')||'';}catch(_e){}
if(old && parseOwnerLink(old,location.origin)){
  const ref=parseOwnerLink(old,location.origin);
  if(!readHistory(localStorage).some(item=>item.eventId===ref.eventId)){
    addExisting(old).catch(()=>{/* Do not erase an inaccessible earlier link. */});
  }
}
