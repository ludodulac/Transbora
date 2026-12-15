import {attachRailCardPicker} from './rail-card-picker.mjs';
import {enableDesktopEventTimes,parseEventTime} from './event-time-input.mjs';
import {fromRows,displayName,plain,MAX_PARTICIPANTS,isoDate,deduplicateStopName} from './events-model.mjs';
import {prepareFeeds,planEvent,eventBoundaries,eventForPerson} from './event-planner.mjs';
import {directorySave,inPersonalSpace,scopedStorage,syncPersonalEvent} from './personal-space.mjs';
import {renderExtraTripEditor} from './event-extra-trip-editor.mjs';
import {extraTripLabel} from './event-extra-trips.mjs';
import {attachParticipantRegister,eventTraveler} from './event-participant-register.mjs';
import {attachCommuneInput} from './commune-suggestions.mjs';
import {stationSuggestions} from './station-suggestions.mjs';
import {officialIndex} from './connections.mjs';
import {parisTime,parisDate} from './time-zones.mjs';
import {durationText} from './engine.mjs';
import {riskDetails} from './risk-details.mjs';
import {serviceSummary,sameClockOptions} from './journey-display.mjs';
import {api,buildChoicePeople,choiceUrl,statusUrl,textLinks,sharingModes,otherSharingMode,addSharingLabel,travelerLinkLabel} from './native-choices.mjs';
import {draftFields,draftTravellerFields,hasDraftWork,saveDraft,restoreDraft,eraseDraft} from './event-draft.mjs';
import {registerHistory,parseOwnerLink} from './event-history.mjs';
import {fetchOfficialJourneys,mergeOfficialJourneys,fetchOfficialExtraTrip,mergeOfficialExtraTrips} from './sncf-compare.mjs';
import {curateJourneys} from './journey-quality.mjs';
import {
  buildTemplate,buildOrganizer,buildIndividual,bytes,saveBytes,fileName,
  importTemplate,readDecisions
} from './excel-exports.mjs';

const $=id=>document.getElementById(id);
const draftStorage=scopedStorage();
const browserSession=scopedStorage(globalThis.sessionStorage);
const SITE_FILE_SIZE=5*1024*1024;
let manifest=null,participants=[],plans=new Map(),choices={},prepared=null,officialRules=new Map();
let isBusy=false,hasSearched=false,nextId=1,activeStep=1,currentView='wizard';
let published=null;
let searchWorker=null,cancelActiveSearch=null,stopRequested=false;
let draftSaving=null,restoredDraft=false,pendingDraft=null,draftDefaults=null,lastDraftSnapshot='';
let stationNames=[];
const placeInput=$('event-destination');
const eventPlace=attachCommuneInput({input:placeInput,list:$('event-communes'),status:$('event-place-status'),
  stationMatches:value=>stationSuggestions(stationNames,value,12),
  onSelect:()=>placeInput.dispatchEvent(new Event('change',{bubbles:true}))
});
const eventFieldIds=['event-title','event-destination','event-start-date','event-start-time','event-end-date',
  'event-end-time','include-outward','include-return','arrival-margin','departure-margin',
  'ev-mode','ev-buffer','ev-count','ev-reduced-margin','ev-risky-interstation'];

function node(tag,cls,value){
  const item=document.createElement(tag);
  if(cls)item.className=cls;
  if(value!==undefined)item.textContent=value;
  return item;
}
function status(message,error=false){
  const s=$('global-status');s.textContent=message;
  s.classList.toggle('has-error',error);
}
function msg(element,message,error=false){
  element.textContent=message;
  element.classList.toggle('error-text',error);
}
function excelReady(){
  if(!globalThis.ExcelJS?.Workbook)throw new Error(
    'La bibliothèque Excel n’a pas pu se charger. Vérifiez votre connexion Internet puis actualisez cette page.');
  return globalThis.ExcelJS;
}
function dateParis(days=0){
  const now=new Date();
  now.setDate(now.getDate()+days);
  const formatter=new Intl.DateTimeFormat('fr-CA',{
    timeZone:'Europe/Paris',year:'numeric',month:'2-digit',day:'2-digit'
  });
  return formatter.format(now);
}
function readEvent(){
  const title=$('event-title').value.trim();
  const destination=$('event-destination').value.trim();
  const startDate=$('event-start-date').value,endDate=$('event-end-date').value;
  const startTime=parseEventTime($('event-start-time').value),endTime=parseEventTime($('event-end-time').value);
  const includeOutward=$('include-outward').checked;
  const includeReturn=$('include-return').checked;
  const outwardDate='';
  const returnDate='';
  if(!includeOutward&&!includeReturn)
    throw new Error('Sélectionnez au moins un trajet : aller ou retour.');
  if(!title||!destination||destination.length<3||!startDate||!endDate)
    throw new Error('Indiquez le nom, le lieu, le début et la fin de l’événement.');
  if(!startTime||!endTime)throw new Error('Saisissez les heures au format 24 h, par exemple 17:03.');
  if(!isoDate(startDate)||!isoDate(endDate)||(outwardDate&&!isoDate(outwardDate))||(returnDate&&!isoDate(returnDate)))
    throw new Error('Date d’événement, d’aller ou de retour invalide.');
  const out={title,destination,...(eventPlace.selection?{destinationCommune:eventPlace.selection}:{}),startDate,startTime,endDate,endTime,outwardDate,returnDate,
    includeOutward,includeReturn,
    arrivalMargin:Number($('arrival-margin').value),departureMargin:Number($('departure-margin').value)};
  eventBoundaries(out);
  return out;
}
function readSettings(){
  return {mode:$('ev-mode').value,connections:'auto',
    buffer:$('ev-buffer').value,maxOptions:Number($('ev-count').value),
    allowReducedMargin:$('ev-reduced-margin').checked,
    allowRiskyInterstation:$('ev-risky-interstation').checked};
}
function updateButtons(){
  const hasPeople=participants.length>0;
  $('search-everyone').disabled=isBusy||!hasPeople||!manifest;
  const havePlans=hasSearched&&plans.size>0;
  for(const id of ['export-organizer','export-personal-zip','export-followup','prepare-native-group','prepare-native-individual']){
    $(id).disabled=isBusy||!havePlans;
  }
  for(const id of ['export-organizer','export-personal-zip','prepare-native-group','prepare-native-individual']){
    $(id).hidden=!havePlans;
  }
  $('individual-details').hidden=!havePlans;
  $('copy-invitation').hidden=!havePlans;
  $('download-template').disabled=isBusy;
  const next=$('wizard-next'),search=$('search-everyone');
  if(currentView==='wizard'){
    const isThird=activeStep===3;
    next.hidden=activeStep===4 || (isThird&&!havePlans);
    search.hidden=!isThird || havePlans;
    next.disabled=isBusy;
    $('wizard-back').hidden=activeStep===1;
    $('wizard-actions').hidden=false;
  }
}
function invalidate(){
  plans=new Map();choices={};hasSearched=false;published=null;
  $('native-ready').hidden=true;
  $('share-mode-options').hidden=false;
  $('journey-recap').replaceChildren();
  $('individual-files').replaceChildren(node('p','muted','Lancez la recherche.'));
  msg($('reply-status'),'');
  updateButtons();
}
function currentDraftFields(){
  return Object.fromEntries(draftFields.map(id=>{
    const field=$(id);
    return [id,!field?'':field.type==='checkbox'?field.checked:field.value];
  }));
}
function storeDraft(){
  clearTimeout(draftSaving);draftSaving=null;
  if(pendingDraft||!draftDefaults)return;
  const draft={fields:currentDraftFields(),participants,step:activeStep,destinationCommune:eventPlace.selection};
  const snapshot=JSON.stringify(draft);
  // A page merely visited/restored by the browser must not overwrite edits
  // made later in another tab. Save only real changes to this editor session.
  if(snapshot!==lastDraftSnapshot&&hasDraftWork(draft,draftDefaults)&&saveDraft(draftStorage,draft))
    lastDraftSnapshot=snapshot;
}
function scheduleDraft(){
  if(pendingDraft)return;
  clearTimeout(draftSaving);
  draftSaving=setTimeout(storeDraft,150);
}
function discardCurrentDraft(){
  if(!eraseDraft(draftStorage))return false;
  clearTimeout(draftSaving);draftSaving=null;pendingDraft=null;lastDraftSnapshot='';
  return true;
}
window.addEventListener('pagehide',storeDraft);
// Save before the browser follows a navigation, even if a field was still
// focused or Safari suspended the timer when opening another screen.
document.addEventListener('click',event=>{
  const link=event.target?.closest?.('a[href]');
  if(link&&link.origin===location.origin)storeDraft();
},true);
document.addEventListener('visibilitychange',()=>{
  if(document.visibilityState==='hidden')storeDraft();
});
function loadSavedDraft(data){
  for(const id of draftFields){
    const field=$(id),value=data.fields[id];
    if(field?.type==='checkbox')field.checked=value===true || value==='true';
    else if(field && value!==undefined)field.value=String(value);
  }
  if(draftTravellerFields.some(id=>$(id).value))$('new-participant-options').open=true;
  eventPlace.restore(data.destinationCommune);
  participants=data.participants.filter(p=>p.last&&p.departure)
    .map(p=>({...p,departure:deduplicateStopName(p.departure)}));
  nextId=1+Math.max(0,...participants.map(p=>Number(String(p.id).replace(/^P-/,''))||0));
  renderPeople();
  restoredDraft=true;
  showStep(data.step,{save:false});
  lastDraftSnapshot=JSON.stringify({fields:currentDraftFields(),participants,step:activeStep,
    destinationCommune:eventPlace.selection});
}
function labelPerson(p){
  return displayName(p)+' · '+p.departure;
}
const personOptionalFields=[
  ['outwardOrigin','Départ à l’aller (si différent)','text'],
  ['outwardDestination','Arrivée à l’aller (si différente)','text'],
  ['returnOrigin','Départ au retour (si différent)','text'],
  ['returnDestination','Arrivée au retour (si différente)','text'],
  ['arrivalDate','Date de présence souhaitée','date'],
  ['arrivalTime','Heure de présence souhaitée','time'],
  ['releaseDate','Date de fin de présence','date'],
  ['releaseTime','Heure de fin de présence','time']
];
function fillStationSuggestions(input=''){
  const list=$('event-stations');
  const suggestions=stationSuggestions(stationNames,input);
  list.replaceChildren(...suggestions.map(entry=>{
    const option=node('option');
    option.value=entry.value;
    option.label=entry.kind==='ville'?'Ville · toutes gares et arrêts':'Gare / arrêt';
    return option;
  }));
}
function attachStationInput(input){
  input.setAttribute('list','event-stations');
  input.addEventListener('focus',()=>fillStationSuggestions(input.value));
  input.addEventListener('input',()=>fillStationSuggestions(input.value));
}
function renderPeople(){
  $('participants-total').textContent=String(participants.length);
  const holder=$('participants-list');
  holder.replaceChildren();
  if(!participants.length){
    holder.append(node('p','muted','Aucun voyageur ajouté.'));
    return;
  }
  const frag=document.createDocumentFragment();
  participants.forEach(p=>{
    const item=node('div','person-chip');
    const content=node('div','person-copy');
    content.append(node('strong',null,displayName(p)));
    content.append(node('span','muted',p.departure+
      (p.outwardDate?' · aller '+p.outwardDate:'')+
      (p.returnDate?' · retour '+p.returnDate:'')));
    const settings=document.createElement('details');settings.className='person-custom';
    const toggle=node('summary',null,'⚙ Modifier mes gares et horaires');settings.append(toggle);
    const form=document.createElement('form');form.className='person-custom-form';
    const defaults={
      outwardOrigin:p.departure,returnDestination:p.departure,
      outwardDestination:$('event-destination').value,
      returnOrigin:$('event-destination').value,
      arrivalDate:$('event-start-date').value,arrivalTime:parseEventTime($('event-start-time').value),
      releaseDate:$('event-end-date').value,releaseTime:parseEventTime($('event-end-time').value)
    };
    const primary=node('div','person-custom-main');
    const advanced=document.createElement('details');advanced.className='person-advanced';
    advanced.append(node('summary',null,'Autres gares et ville habituelle'));
    const extra=node('div','person-advanced-fields');
    const baseLabel=node('label',null,'Ville habituelle (par défaut pour les deux trajets)');
    const baseInput=node('input');baseInput.name='departure';baseInput.type='text';
    baseInput.required=true;baseInput.maxLength=140;baseInput.value=p.departure;
    attachStationInput(baseInput);baseLabel.append(baseInput);extra.append(baseLabel);
    const simple={
      outwardOrigin:'🚉 Je pars de',
      returnDestination:'🏠 Je reviens à',
      arrivalDate:'📅 Je dois être sur place le',
      arrivalTime:'🕒 À cette heure',
      releaseDate:'📅 Je peux repartir le',
      releaseTime:'🕒 À partir de cette heure'
    };
    for(const [key,title,type] of personOptionalFields){
      const label=node('label',null,simple[key]||title);
      const input=node('input');input.name=key;input.type=type;
      input.value=p[key]||defaults[key]||'';
      input.maxLength=type==='text'?140:10;
      if(type==='text')attachStationInput(input);
      label.append(input);
      (Object.hasOwn(simple,key)?primary:extra).append(label);
    }
    form.append(primary);advanced.append(extra);form.append(advanced);
    const actions=node('div','person-custom-actions');
    const submit=node('button','primary','Enregistrer pour '+p.first);submit.type='submit';
    const reset=node('button','secondary','Réinitialiser les personnalisations');
    reset.type='button';
    reset.addEventListener('click',()=>{
      for(const [key] of personOptionalFields)delete p[key];
      invalidate();scheduleDraft();renderPeople();
    });
    actions.append(submit,reset);form.append(actions);
    form.addEventListener('submit',e=>{
      e.preventDefault();
      const values=Object.fromEntries(new window.FormData(form));
      const next={...p,departure:deduplicateStopName(String(values.departure||'').trim())};
      if(next.departure.length<3){alert('Indiquez une ville de départ valide.');return;}
      for(const [key,,type] of personOptionalFields){
        const value=String(values[key]||'').trim();
        if(value && type==='text' && value.length<3){alert('Ville trop courte : '+key);return;}
        const fallback=(key==='outwardOrigin'||key==='returnDestination')?next.departure:defaults[key];
        if(value && value!==fallback)next[key]=value;else delete next[key];
      }
      try{eventForPerson(readEvent(),next);}
      catch(error){alert(error.message);return;}
      Object.assign(p,next);
      for(const [key] of personOptionalFields)if(!Object.hasOwn(next,key))delete p[key];
      invalidate();scheduleDraft();renderPeople();
      msg($('import-status'),'Réglages personnalisés enregistrés pour '+displayName(p)+'.');
    });
    settings.append(form);
    const remove=node('button','mini-button','Supprimer');
    remove.type='button';remove.setAttribute('aria-label','Supprimer '+displayName(p));
    remove.addEventListener('click',()=>{
      participants=participants.filter(x=>x.id!==p.id);
      invalidate();renderPeople();scheduleDraft();
    });
    const personalized=personOptionalFields.some(([key])=>p[key]);
    if(personalized)content.append(node('span','person-custom-badge','Horaires ou lieux personnalisés'));
    const extraEditor=renderExtraTripEditor(document,p,{
      eventPlace:defaults.outwardDestination,eventDate:defaults.arrivalDate,attachStationInput,
      desktop:window.matchMedia?.('(hover: hover) and (pointer: fine)')?.matches===true,
      onChange:()=>{invalidate();scheduleDraft();}
    });
    item.append(content,remove,settings,extraEditor);frag.append(item);
  });
  holder.append(frag);
}
function includeParticipants(items){
  const seen=new Set(participants.map(p=>[p.first,p.last,p.departure].map(x=>x.toLowerCase()).join('|')));
  let added=0,duplicates=0,corrected=0;
  for(const original of items){
    const departure=deduplicateStopName(original.departure);
    const incoming={...original,departure};
    if(departure!==original.departure)corrected++;
    const key=[incoming.first,incoming.last,incoming.departure].map(x=>x.toLowerCase()).join('|');
    if(seen.has(key)){duplicates++;continue;}
    if(participants.length>=MAX_PARTICIPANTS)break;
    const id='P-'+String(nextId++).padStart(3,'0');
    participants.push({...incoming,id});
    seen.add(key);added++;
  }
  if(added)invalidate();
  renderPeople();scheduleDraft();
  return {added,duplicates,corrected};
}
async function init(){
  enableDesktopEventTimes(
    [$('event-start-time'),$('event-end-time')],
    window.matchMedia?.('(hover: hover) and (pointer: fine)')?.matches===true
  );
  // The prototype no longer needs the old owner activation code. Remove any
  // previous locally saved credential without touching event drafts or links.
  try{globalThis.localStorage?.removeItem('transbora_owner_activation_v1');}catch(_e){}

  // Event dates are deliberately empty until entered. Do not silently reuse
  // a different date for a trip (this caused the 25/29 October confusion).
  $('event-start-date').value='';
  $('event-end-date').value='';
  const updateTravelOptions=()=>{
    const aller=$('include-outward').checked,retour=$('include-return').checked;
    $('arrival-margin').disabled=!aller;
    $('departure-margin').disabled=!retour;
    const summary=$('etape-1').querySelector('details > summary');
    if(summary)summary.textContent='Options · '+(aller&&retour?'Aller + retour':aller?'Aller':retour?'Retour':'Aucun trajet');
  };
  updateTravelOptions();
  for(const id of ['include-outward','include-return'])
    $(id).addEventListener('change',updateTravelOptions);
  const updateRiskMode=()=>{
    const busOnly=$('ev-mode').value==='bus';
    const risk=$('ev-risky-interstation');
    risk.disabled=busOnly;
    if(busOnly)risk.checked=false;
    risk.closest('label').hidden=busOnly;
  };
  $('ev-mode').addEventListener('change',updateRiskMode);
  updateRiskMode();
  const syncEventEnd=()=>{
    // Set end to the same moment whenever the start changes. The user can then
    // change either end field without having to redo the whole date or time.
    $('event-end-date').value=$('event-start-date').value;
    $('event-end-time').value=$('event-start-time').value;
    invalidate();
  };
  for(const id of ['event-start-date','event-start-time'])
    $(id).addEventListener('change',syncEventEnd);
  for(const id of eventFieldIds){
    $(id).addEventListener('change',()=>{invalidate();scheduleDraft();});
    $(id).addEventListener('input',scheduleDraft);
  }
  for(const id of draftTravellerFields){
    $(id).addEventListener('input',scheduleDraft);
    $(id).addEventListener('change',scheduleDraft);
  }
  draftDefaults=currentDraftFields();
  const saved=restoreDraft(draftStorage);
  if(hasDraftWork(saved,draftDefaults)&&new URLSearchParams(location.search).get('resume')==='1'){
    loadSavedDraft(saved);updateTravelOptions();updateRiskMode();
    status(saved.step===3?'Brouillon repris. Vous pouvez relancer la recherche des trajets.':'Brouillon repris.');
  }else if(hasDraftWork(saved,draftDefaults)){
    pendingDraft=saved;
    const dialog=$('resume-event-draft');
    const title=saved.fields['event-title']?.trim()||'Événement sans nom';
    $('draft-name').textContent=title+' · Étape '+saved.step+' sur 4';
    dialog.addEventListener('cancel',event=>event.preventDefault());
    $('resume-draft').onclick=()=>{
      const draft=pendingDraft;
      pendingDraft=null;dialog.close();
      loadSavedDraft(draft);updateTravelOptions();updateRiskMode();
      status(draft.step===3?'Brouillon repris. Vous pouvez relancer la recherche des trajets.':'Brouillon repris.');
    };
    $('discard-draft').onclick=()=>{
      if(!discardCurrentDraft()){
        $('draft-error').textContent='Ce navigateur n’a pas pu effacer le brouillon.';
        return;
      }
      dialog.close();$('event-title').focus();
    };
    dialog.showModal();
  }
  try{
    const response=await fetch('./data/manifest.json',{cache:'no-store'});
    if(!response.ok)throw new Error('HTTP '+response.status);
    manifest=await response.json();
    if(!manifest?.sources?.some(s=>s.status==='ok'))throw new Error('Aucune source GTFS active');
    status('Prêt : '+manifest.sources.filter(s=>s.status==='ok').length+
      ' sources de transport disponibles. '+(restoredDraft?
        'Votre événement et vos voyageurs ont été retrouvés. Vous pouvez relancer la recherche.':
        'Créez un événement puis ajoutez les voyageurs.'));
    let stations;
    try{
      const res=await fetch('./data/stations.json');
      if(res.ok)stations=await res.json();
    }catch(_error){/* Suggestions are optional; manual city names still work. */}
    stationNames=Array.isArray(stations)?stations.filter(x=>typeof x==='string'):[];
    fillStationSuggestions('');
    attachStationInput($('add-from'));
  }catch(error){
    status('Recherche indisponible : '+error.message+'. Le modèle Excel reste téléchargeable.',true);
  }
  updateButtons();
}
async function download(book,prefix){
  const result=await bytes(book);
  saveBytes(result,prefix+'.xlsx');
}
function busy(flag){
  isBusy=flag;updateButtons();
}
function useResultStatus(summary,errors=[]){
  msg($('import-status'),summary+(errors.length?' · '+errors.slice(0,6).join(' / '):''),Boolean(errors.length));
}
$('download-template').addEventListener('click',async()=>{
  try{
    busy(true);
    await download(buildTemplate(excelReady()),'Transbora_MODELE_liste_participants');
    status('Modèle Excel téléchargé. Remplissez la feuille Participants puis réimportez-la.');
  }catch(error){status(error.message,true);}finally{busy(false);}
});
$('import-participants').addEventListener('change',async event=>{
  const file=event.target.files?.[0];
  if(!file)return;
  try{
    if(!/\.xlsx$/i.test(file.name)||file.size>SITE_FILE_SIZE)
      throw new Error('Sélectionnez un fichier .xlsx de moins de 5 Mo.');
    busy(true);
    const {participants:found,errors}=await importTemplate(excelReady(),await file.arrayBuffer());
    const {added,duplicates,corrected}=includeParticipants(found);
    useResultStatus(added+' participant(s) ajouté(s) depuis '+file.name+
      (duplicates?' · '+duplicates+' doublon(s) ignoré(s)':'')+
      (corrected?' · '+corrected+' ville(s) répétée(s) corrigée(s)':''),errors);
    status('Import terminé : '+participants.length+' personne(s) dans le dossier.');
  }catch(error){msg($('import-status'),error.message,true);}finally{
    busy(false);event.target.value='';
  }
});
const travelerForm=$('manual-person');
function addEventTraveler(person){
  if(participants.length>=MAX_PARTICIPANTS){
    msg($('import-status'),'Limite de 100 voyageurs atteinte.',true);return false;
  }
  const {added,duplicates,corrected}=includeParticipants([person]);
  useResultStatus((added?'Voyageur ajouté.':'Personne déjà présente.')+
    (corrected?' Nom de ville répété automatiquement corrigé : '+deduplicateStopName(person.departure)+'.':''),
    duplicates?['Doublon ignoré.']:[]);
  return Boolean(added);
}
attachParticipantRegister({root:$('participant-register'),onAdd:addEventTraveler});
attachRailCardPicker(travelerForm.querySelector('[data-rail-card-picker]'));
travelerForm.addEventListener('submit',async event=>{
  event.preventDefault();
  if(participants.length>=MAX_PARTICIPANTS){
    msg($('import-status'),'Limite de 100 voyageurs atteinte.',true);return;
  }
  const person={first:$('add-first').value.trim(),last:$('add-last').value.trim(),
    departure:$('add-from').value.trim(),outwardDate:'',returnDate:'',notes:''};
  if(!person.first||!person.last||person.departure.length<3){
    msg($('import-status'),'Renseigne le prénom, le nom et le lieu de départ habituel.',true);return;
  }
  const button=$('create-participant');
  if(button.disabled)return;
  button.disabled=true;
  const draftFields=[...travelerForm.querySelectorAll('input,select,button')].filter(el=>!el.disabled&&el!==button);
  for(const field of draftFields)field.disabled=true;
  msg($('import-status'),'Enregistrement de la fiche…');
  let saved;
  try{
    saved=await directorySave({...person,reductionCards:$('add-reduction-cards').value});
  }catch(error){
    msg($('import-status'),error?.message||'La fiche n’a pas pu être enregistrée. Réessaie.',true);
    return;
  }finally{
    for(const field of draftFields)field.disabled=false;
    button.disabled=false;
  }
  const added=addEventTraveler(eventTraveler(saved));
  travelerForm.reset();
  $('new-participant-options').open=false;
  storeDraft();
  msg($('import-status'),added?'Fiche enregistrée et voyageur ajouté.':'Fiche enregistrée dans le répertoire, mais le voyageur n’a pas été ajouté. Vérifie la liste de l’événement.',!added);
});
$('clear-participants').addEventListener('click',()=>{
  if(!participants.length)return;
  if(!confirm('Effacer les personnes de ce brouillon et tous les résultats de recherche ?'))return;
  participants=[];nextId=1;invalidate();renderPeople();storeDraft();
  msg($('import-status'),'Liste effacée.');
});
function showJourney(j,day){
  const actual=j.date||day;
  return parisDate(actual,j.departure)+' '+parisTime(actual,j.departure)
    +' → '+parisDate(actual,j.arrival)+' '+parisTime(actual,j.arrival)+
    ' · '+durationText(j.arrival-j.departure)+' · '+(j.changes||0)+' chgt';
}
function prettyTravelDate(value){
  // parisDate() yields DD/MM/YYYY; construct the local calendar date
  // without browser-dependent parsing or local timezone shifts.
  const match=/^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value);
  if(!match)return value;
  const [,day,month,year]=match;
  return new Intl.DateTimeFormat('fr-FR',{
    weekday:'long',day:'numeric',month:'long',timeZone:'UTC'
  }).format(new Date(year+'-'+month+'-'+day+'T12:00:00Z'));
}
function renderSearchResults(issues){
  const holder=$('journey-recap');holder.replaceChildren();
  if(issues.length){
    const notice=node('div','notice warning','Certains trajets n’ont pas été trouvés : '+issues.slice(0,7).join(' / '));
    holder.append(notice);
  }
  for(const p of participants){
    const plan=plans.get(p.id);
    if(!plan)continue;
    const card=node('article','recap-person');
    card.append(node('strong',null,displayName(p)+' · '+p.departure));
    const line=node('div','recap-columns');
    const requested=readEvent();
    for(const [label,list,dates,reason] of [
      ...(requested.includeOutward?[['ALLER',plan.outward,plan.outwardDates||[plan.outwardDate],plan.reasons?.A]]:[]),
      ...(requested.includeReturn?[['RETOUR',plan.returning,plan.returnDates||[plan.returnDate],plan.reasons?.R]]:[]),
      ...(plan.extraTrips||[]).map((trip,index)=>[
        extraTripLabel(trip,index),trip.routes,[trip.date],trip.reason
      ])
    ]){
      const side=node('div','recap-side');
      side.append(node('span','pill',label+' · meilleurs horaires'));
      if(!list.length){
        const explanations={
          unknown_origin:'Ville de départ absente de nos horaires.',
          unknown_destination:'Ville d’arrivée absente de nos horaires.',
          no_published_data:'Horaires non publiés pour cette période.',
          incomplete:'Recherche incomplète : le délai de calcul a été atteint.',
          not_found:'Aucun trajet correspondant aux marges et aux correspondances autorisées.',
          already_here:'Aucun déplacement nécessaire : ville ou gare de départ et d’arrivée identiques.',
          return_window_empty:'Aucun retour adapté trouvé dans les 48 h suivant la fin de présence (marge comprise). Le logiciel ne propose pas de trains plusieurs semaines après l’événement.'
        };
        side.append(node('p','no-options',
          (explanations[reason]||'Pas de proposition trouvée.')+
          ' Cela ne signifie pas qu’aucun transport ne circule. Vérifiez aussi le site du transporteur.'));
        if(reason==='not_found'||reason==='incomplete')
          side.append(node('p','route-through','Transbora essaie automatiquement les trajets directs, puis 1 et 2 changements.'));
      }
      let riskGroupShown=false;
      list.forEach((j,index)=>{
        if(j.riskAlternative&&!riskGroupShown){
          side.append(node('div','route-risk-group',
            '⚠ Alternatives à risque — ajoutées uniquement à votre demande. '+
            'Transfert entre gares non vérifié : validation obligatoire avant achat.'));
          riskGroupShown=true;
        }
        const day=j.date||dates[0];
        const riskWarnings=riskDetails(j,day);
        const riskSeverity=riskWarnings.some(r=>r.severity==='high')?' risk-high':
          j.riskAlternative?' risk-unverified':'';
        const option=node('article','recap-route'+(j.riskAlternative?' risk-option':'')+riskSeverity);
        const legs=j.legs?.length?j.legs:[j];
        const operator=[...new Set(legs.map(t=>t.provider).filter(Boolean))].join(' · ');
        const modes=new Set(legs.map(t=>t.mode));
        const transport=modes.size>1?'🚆🚌 Train + autocar':
          modes.has('bus')?'🚌 Autocar':'🚆 Train';
        option.append(node('span','route-option-heading','Option '+(index+1)+' · '+transport+
          (operator?' · '+operator:'')));
        const departure=parisDate(day,j.departure),arrival=parisDate(day,j.arrival);
        option.append(node('span','route-calendar',
          prettyTravelDate(departure)+
          (departure!==arrival?' → '+prettyTravelDate(arrival):'')));
        option.append(node('strong','route-clock',
          parisTime(day,j.departure)+' → '+parisTime(day,j.arrival)));
        const changes=legs.length>1?legs.length-1:0;
        option.append(node('span','route-meta',durationText(j.arrival-j.departure)+
          ' · '+(changes===0?'Direct':changes+' correspondance'+(changes>1?'s':''))));
        if(j.efficientAlternative)option.append(node('span','route-benefit','Alternative beaucoup plus courte : arrivée un peu plus tard.'));
        if(j.marginReduced)option.append(node('span','route-warning',
          '⚠ Alternative : '+j.actualMarginMinutes+' min disponibles au lieu des '+
          j.requestedMarginMinutes+' min demandées. L’organisateur doit valider le temps entre gare et lieu.'));
        const from=legs[0].from||'',to=legs.at(-1).to||'';
        if(from&&to)option.append(node('span','route-stations',from+' → '+to));
        option.append(node('span','route-service',serviceSummary(j)));
        if(j.mode==='bus'&&j.tripKey&&list.some((other,k)=>
          k!==index&&other.tripKey===j.tripKey)){
          option.classList.add('route-same-service');
          option.append(node('span','route-same-vehicle',
            '🚌 Même service d’autocar proposé avec plusieurs arrêts de montée. '+
            'Vérifiez l’arrêt précis avant de choisir.'));
        }
        if(list.some((other,k)=>k!==index&&sameClockOptions(j,other)))
          option.append(node('span','route-duplicate-note',
            'ℹ Horaires identiques à une autre proposition : plusieurs trains ou parcours '+
            'peuvent partager ces heures. Vérifiez le numéro du train avant achat.'));
        if(changes){
          const through=legs.slice(0,-1).map(x=>x.to).filter(Boolean).join(' · ');
          if(through)option.append(node('span','route-through','Via '+through));
          const transfers=j.transfers||(j.transfer?[j.transfer]:[]);
          for(const t of transfers){
            if(t.riskType==='paris_interstation')continue;
            option.append(node('span','route-transfer-meta',
              'Correspondance à '+t.station+
              (t.departureStation&&t.departureStation!==t.station?
                ' → '+t.departureStation:'')+
              ' · '+Math.floor(t.waitingSeconds/60)+' min entre les transports.'));
          }
        }
        for(const risk of riskWarnings){
          const warning=node('div','route-risk-details');
          warning.append(node('strong',null,risk.shortTitle));
          for(const line of risk.lines)warning.append(node('p',null,line));
          option.append(warning);
        }
        side.append(option);
      });
      line.append(side);
    }
    card.append(line);holder.append(card);
  }
}
function renderIndividualButtons(event){
  const holder=$('individual-files');holder.replaceChildren();
  for(const p of participants){
    const item=node('div','file-row');
    item.append(node('span',null,'👤 '+displayName(p)));
    const actions=node('div','file-actions');
    const btn=node('button','mini-button','⬇ Excel');
    btn.type='button';
    btn.addEventListener('click',async()=>{
      try{
        busy(true);
        await download(buildIndividual(excelReady(),event,p,plans,choices),
          'Transbora_'+fileName(event.title)+'_'+fileName(displayName(p)));
        status('Fichier individuel créé pour '+displayName(p)+'.');
      }catch(error){status(error.message,true);}finally{busy(false);}
    });
    actions.append(btn);
    if(typeof navigator.share==='function'){
      const shareBtn=node('button','mini-button','📤 Partager');
      shareBtn.type='button';
      shareBtn.addEventListener('click',async()=>{
        try{
          busy(true);
          const name='Transbora_'+fileName(event.title)+'_'+fileName(displayName(p))+'.xlsx';
          const buffer=await bytes(buildIndividual(excelReady(),event,p,plans,choices));
          const file=new File([buffer],name,{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
          if(!navigator.canShare?.({files:[file]}))throw new Error('Le partage de fichiers n’est pas pris en charge ici : utilisez ⬇ Excel.');
          await navigator.share({files:[file],title:'Propositions de trajet de '+displayName(p)});
        }catch(error){
          if(error.name!=='AbortError')status(error.message,true);
        }finally{busy(false);}
      });
      actions.append(shareBtn);
    }
    item.append(actions);holder.append(item);
  }
}
/** Run expensive day-by-day GTFS scans in a worker to keep Android UI responsive. */
async function performSearch(event,settings){
  // No arbitrary deadline: stop when valid options are found or published
  // timetables have been exhausted. Work stays in the background worker.
  const limits={};
  const progress=(done,total,p)=>{
    $('progress').value=Math.round(done/total*100);
    $('progress-label').textContent=done+' / '+total+' voyageur(s)';
    $('search-detail').textContent='Terminé pour '+displayName(p);
  };
  const onDay=({person,kind,date,searched})=>{
    $('search-detail').textContent=person.first+' '+person.last+' · '+
      (kind==='A'?'Aller':'Retour')+' · horaires du '+date+' ('+searched+' jour(s) examinés)';
  };
  if(typeof Worker!=='undefined'){
    return new Promise((resolve,reject)=>{
      const worker=new Worker(new URL('./search-worker.mjs',import.meta.url),{type:'module'});
      searchWorker=worker;
      let completed=false;
      const finish=(error,value)=>{
        if(completed)return;
        completed=true;worker.terminate();searchWorker=null;
        cancelActiveSearch=null;
        if(error)reject(error);else resolve(value);
      };
      cancelActiveSearch=()=>finish(new Error('Recherche arrêtée. Votre événement et vos voyageurs sont conservés.'));
      worker.onmessage=e=>{
        const msg=e.data||{};
        if(msg.type==='stage')$('search-detail').textContent=msg.label;
        if(msg.type==='progress'){
          $('progress').value=Math.round(msg.done/msg.total*100);
          $('progress-label').textContent=msg.done+' / '+msg.total+' voyageur(s)';
          $('search-detail').textContent='Terminé pour '+msg.name;
        }
        if(msg.type==='day')$('search-detail').textContent=msg.name+' · '+
          (msg.kind==='A'?'Aller':'Retour')+' · '+
          (msg.level===0?'Sans changement · ':msg.level===1?'1 changement · ':msg.level===2?'2 changements · ':'')+
          msg.date;
        if(msg.type==='error')finish(new Error(msg.message));
        if(msg.type==='complete')finish(null,{plans:new Map(msg.plans),
          issues:msg.issues,partial:msg.partial});
      };
      worker.onerror=()=>finish(new Error('Le moteur de recherche est indisponible. Rechargez les horaires et réessayez.'));
      worker.postMessage({event,people:participants,settings,manifest,limits});
    });
  }
  // Test runners and old browsers without module workers.
  if(!prepared){
    prepared=await prepareFeeds(manifest);
    if(!prepared.feeds.length)throw new Error('Aucun horaire disponible.');
    try{
      const r=await fetch('./data/mct.json');
      if(r.ok)officialRules=officialIndex(await r.json());
    }catch(_error){}
  }
  const result=await planEvent(event,participants,prepared.feeds,settings,
    officialRules,progress,{...limits,shouldAbort:()=>stopRequested,onDay});
  return {plans:result.plans,issues:[...prepared.issues,...result.issues],partial:result.partial};
}
/** Improve near-term train suggestions using the official SNCF planner,
 * then retain GTFS results whenever API coverage or the service is missing.
 * The token and all credentials remain on the server.
 */
async function compareWithSncf(event,settings){
  if(settings.mode==='bus')return {added:0,success:0,failed:0,outside:0};
  const tasks=[];
  for(const person of participants){
    for(const [kind,enabled] of [['A',event.includeOutward],['R',event.includeReturn]]){
      if(enabled)tasks.push({person,kind});
    }
    for(const trip of plans.get(person.id)?.extraTrips||[])tasks.push({person,trip});
  }
  let cursor=0,added=0,success=0,failed=0,outside=0;
  const run=async()=>{
    while(cursor<tasks.length&&!stopRequested){
      const {person,kind,trip}=tasks[cursor++];
      const diagnostic=state=>{
        if(state==='success')success++;
        else if(state==='outside_coverage')outside++;
        else failed++;
      };
      const additional=await (trip?fetchOfficialExtraTrip(trip,settings,diagnostic):
        fetchOfficialJourneys(event,person,kind,settings,diagnostic));
      if(!additional.length)continue;
      if(trip){
        const prior=new Set(trip.routes.map(x=>x.key||x.id));
        trip.routes=mergeOfficialExtraTrips(trip.routes,additional,settings.maxOptions);
        added+=trip.routes.filter(x=>!prior.has(x.key||x.id)).length;
        trip.reason=null;
        continue;
      }
      const plan=plans.get(person.id);
      if(!plan)continue;
      const prop=kind==='A'?'outward':'returning';
      const previous=plan[prop]||[];
      const combined=mergeOfficialJourneys(previous,additional,kind,event,person,settings.maxOptions);
      const prior=new Set(previous.map(x=>x.key||x.id));
      added+=combined.filter(x=>!prior.has(x.key||x.id)).length;
      plan[prop]=combined;
      if(combined.length)plan.reasons[kind]=null;
    }
  };
  await Promise.all(Array.from({length:Math.min(3,tasks.length)},()=>run()));
  return {added,success,failed,outside};
}
$('cancel-search').addEventListener('click',()=>{
  stopRequested=true;
  if(cancelActiveSearch)cancelActiveSearch();
  $('search-detail').textContent='Arrêt en cours…';
});
$('search-everyone').addEventListener('click',async()=>{
  try{
    if(!participants.length)throw new Error('Ajoutez au moins un voyageur.');
    const event=readEvent(),settings=readSettings();
    stopRequested=false;
    busy(true);invalidate();storeDraft();
    $('progress-box').hidden=false;$('progress').value=0;
    $('progress-label').textContent='0 / '+participants.length+' voyageur(s)';
    $('search-detail').textContent='Préparation des données horaires…';
    status('');
    const result=await performSearch(event,settings);
    plans=result.plans;hasSearched=true;
    let sncf={added:0,success:0,failed:0,outside:0};
    if(settings.mode!=='bus'){
      $('search-detail').textContent='Comparaison des itinéraires avec l’API officielle SNCF…';
      try{sncf=await compareWithSncf(event,settings);}
      catch{sncf.failed++; /* GTFS results are never thrown away. */ }
    }
    for(const plan of plans.values()){
      plan.outward=curateJourneys(plan.outward,'A');
      plan.returning=curateJourneys(plan.returning,'R');
      for(const trip of plan.extraTrips||[])trip.routes=curateJourneys(trip.routes,'R');
    }
    const gaps=participants.reduce((total,p)=>{
      const plan=plans.get(p.id);
      return total+(event.includeOutward&&!plan.outward.length?1:0)
        +(event.includeReturn&&!plan.returning.length?1:0)
        +(plan.extraTrips||[]).filter(trip=>!trip.routes.length).length;
    },0);
    renderSearchResults(result.issues);
    renderIndividualButtons(event);
    const sncfLabel=settings.mode==='bus'?' · Mode autocar, API SNCF non utilisée.':
      sncf.success>0?' · API SNCF consultée ('+sncf.success+' recherche(s) ; '+
        sncf.added+' proposition(s) retenue(s)).':
      sncf.failed>0?' · ⚠ API SNCF temporairement indisponible : horaires GTFS utilisés.':
      ' · API SNCF hors période ou sans trajet compatible : horaires GTFS utilisés.';
    status((result.partial?
      'Recherche partielle : '+gaps+' trajets sans option affichée. Une autre recherche peut trouver davantage de trains.':
      'Recherche terminée : '+participants.length+' voyageur(s), '+gaps+
      ' trajet(s) sans option dans les horaires consultés. Vérifiez avant de réserver.')+sncfLabel,
      Boolean(result.partial||gaps));
    updateButtons();
    $('journey-recap').scrollIntoView({behavior:'smooth',block:'nearest'});
  }catch(error){
    if(error.message==='Recherche arrêtée. Votre événement et vos voyageurs sont conservés.')
      status(error.message,false);
    else status(error.message,true);
  }finally{
    $('progress-box').hidden=true;busy(false);storeDraft();
  }
});
// Google Sheets is private and owned by the logged-in user. The public repo
// never contains their Sheet identifier nor personal event data.
const shareStatus=message=>msg($('native-status'),message,false);
async function copyLink(value){
  try{await navigator.clipboard.writeText(value);shareStatus('✓ Lien copié.');}
  catch{window.prompt('Copiez ce lien :',value);}
}
async function renderPublished(record,mode){
  published={...record,mode};
  const next=otherSharingMode(published);
  $('switch-sharing-mode').hidden=!next;
  if(next)$('switch-sharing-mode').textContent=addSharingLabel(next);
  $('share-mode-options').hidden=true;
  const dashboard=statusUrl(record.eventId,record.ownerKey);
  $('native-status-link').href=dashboard;
  if(inPersonalSpace())$('native-status-link').removeAttribute('target');
  $('open-replies-native').href=dashboard;
  updateRepliesUI();
  try{browserSession.setItem('transbora_last_dashboard',dashboard);}
  catch{ /* Private mode: organizer must save the displayed link. */ }
  const saved=registerHistory(draftStorage,{
    eventId:record.eventId,ownerKey:record.ownerKey,
    event:readEvent(),peopleCount:participants.length
  });
  const host=$('native-share-links');host.replaceChildren();
  for(const link of record.links){
    const row=node('div','file-row');
    row.dataset.linkMode=link.mode||mode;
    row.append(node('strong',null,travelerLinkLabel(link,mode)));
    const actions=node('div','file-actions');
    const url=choiceUrl(link.token);
    const visit=node('a','mini-button','Ouvrir ↗');
    visit.href=url;visit.target='_blank';visit.rel='noopener noreferrer';
    const copy=node('button','mini-button','Copier');
    copy.type='button';copy.addEventListener('click',()=>copyLink(url));
    actions.append(visit,copy);row.append(actions);host.append(row);
  }
  let historyStatus=saved?' Dossier ajouté à « Mes événements ».':
    ' Attention : la liste locale est indisponible, conservez le lien privé de suivi.';
  if(inPersonalSpace()){
    try{await syncPersonalEvent(record.eventId,record.ownerKey);historyStatus=' Dossier ajouté à ton espace personnel.';}
    catch(error){historyStatus=' Synchronisation incomplète. Conserve le lien privé de suivi pour retrouver ce dossier.';}
  }
  $('native-ready').hidden=false;
  shareStatus(record.links.length+' lien(s) actifs.'+historyStatus);
}
async function createNativeLinks(mode){
  if(isBusy)return;
  try{
    if(!hasSearched)throw new Error('Recherchez d’abord les trajets.');
    if(published&&sharingModes(published).includes(mode)){
      shareStatus('Ces liens sont déjà actifs.');
      return;
    }
    if(published){
      busy(true);shareStatus('Ajout des liens…');
      const result=await api('enable_mode',{eventId:published.eventId,ownerKey:published.ownerKey,mode});
      await renderPublished(result,mode);
    }else{
      const event=readEvent();
      const people=buildChoicePeople(event,participants,plans);
      busy(true);shareStatus('Création des liens privés…');
      const result=await api('create',{event,people,mode});
      await renderPublished(result,mode);
    }
    $('native-ready').scrollIntoView({behavior:'smooth',block:'start'});
    $('native-ready').focus();
  }catch(error){
    const message=error.message;
    msg($('native-status'),message,true);
    status(message,true);
    $('native-status').scrollIntoView({behavior:'smooth',block:'center'});
  }finally{busy(false);}
}
$('copy-private-followup').addEventListener('click',()=>{
  if(published)void copyLink(statusUrl(published.eventId,published.ownerKey));
});
$('prepare-native-group').addEventListener('click',()=>createNativeLinks('group'));
$('prepare-native-individual').addEventListener('click',()=>createNativeLinks('individual'));
$('switch-sharing-mode').addEventListener('click',()=>{
  const mode=published&&otherSharingMode(published);
  if(mode)void createNativeLinks(mode);
});
$('native-copy-all').addEventListener('click',async()=>{
  if(!published)return;
  await copyLink(textLinks(published.links,published.mode));
});
function updateRepliesUI(){
  const available=$('open-replies-native').getAttribute('href')!=='#';
  $('replies-no-folder').hidden=available;
  $('replies-has-folder').hidden=!available;
}
$('go-create-links').addEventListener('click',()=>{
  if(hasSearched)showStep(4);
  else{
    showStep(participants.length?3:1);
    status('Pour obtenir les liens, terminez la recherche puis passez à l’étape 4.');
  }
});
try{
  const last=sessionStorage.getItem('transbora_last_dashboard')||'';
  if(last.startsWith(location.origin+'/'))$('open-replies-native').href=last;
}catch{}
updateRepliesUI();
$('open-replies-native').addEventListener('click',event=>{
  if($('open-replies-native').getAttribute('href')==='#'){
    event.preventDefault();
    msg($('reply-status'),'Créez d’abord les liens à l’étape 4. Le lien du tableau de suivi apparaîtra.',true);
  }
});

$('export-organizer').addEventListener('click',async()=>{
  try{
    busy(true);
    const event=readEvent();
    await download(buildOrganizer(excelReady(),event,participants,plans,choices),
      'Transbora_GROUPE_'+fileName(event.title));
    status('Classeur du groupe téléchargé : trajets demandés, réservations et aide.');
  }catch(error){status(error.message,true);}finally{busy(false);}
});
$('export-followup').addEventListener('click',async()=>{
  try{
    busy(true);
    const event=readEvent();
    await download(buildOrganizer(excelReady(),event,participants,plans,choices),
      'Transbora_SUIVI_RESERVATIONS_'+fileName(event.title));
    status('Tableau de réservation mis à jour avec les choix importés.');
  }catch(error){status(error.message,true);}finally{busy(false);}
});
$('export-personal-zip').addEventListener('click',async()=>{
  try{
    busy(true);
    if(!globalThis.JSZip)throw new Error('Le module ZIP est indisponible. Rechargez la page.');
    const event=readEvent(),archive=new JSZip();
    const names=new Set();
    for(let i=0;i<participants.length;i++){
      const p=participants[i];
      const book=buildIndividual(excelReady(),event,p,plans,choices);
      let name='Transbora_'+fileName(displayName(p))+'_'+p.id+'.xlsx';
      if(names.has(name))name=fileName(displayName(p))+'_'+i+'.xlsx';
      names.add(name);
      archive.file(name,await bytes(book));
      if(i%3===0)await new Promise(resolve=>setTimeout(resolve,0));
    }
    archive.file('LIRE_AVANT_ENVOI.txt',[
      'TRANSBORA — PROPOSITIONS INDIVIDUELLES',
      'Un Excel par voyageur. Ne transmettez à chacun QUE son fichier .xlsx.',
      'Dans chaque Excel, remplir X pour UN ALLER et UN RETOUR.',
      'Renvoyer les fichiers complétés à l’organisateur par e-mail.',
      'Les horaires sont théoriques. Aucun billet n’est réservé.',
      'Données personnelles : conserver ces fichiers de manière sécurisée.'
    ].join('\r\n'));
    const zipped=await archive.generateAsync({type:'blob',compression:'DEFLATE',compressionOptions:{level:4}});
    saveBytes(zipped,'Transbora_INDIVIDUELS_'+fileName(event.title)+'.zip','application/zip');
    status(participants.length+' fichiers personnels regroupés en un ZIP, prêt à être partagé individuellement.');
  }catch(error){status(error.message,true);}finally{busy(false);}
});
$('copy-invitation').addEventListener('click',async()=>{
  try{
    const event=readEvent();
    const message=['Bonjour,','',
      'Pour préparer votre déplacement pour '+event.title+' à '+event.destination+
      ', vous trouverez ci-joint un fichier Excel avec plusieurs propositions d’horaires.',
      'Ouvrez « Mes choix », inscrivez X dans la colonne jaune sur un ALLER et un RETOUR,'+
      ' puis renvoyez-moi le fichier enregistré en pièce jointe.',
      'Aucun billet n’est réservé à ce stade : les horaires et tarifs seront vérifiés avant achat.',
      '','Merci !'].join('\n');
    await navigator.clipboard.writeText(message);
    msg($('copy-invitation-status'),'✅ Message copié : collez-le dans votre e-mail avec le fichier Excel.');
  }catch(error){
    msg($('copy-invitation-status'),'Copie non disponible : '+error.message,true);
  }
});
$('import-replies').addEventListener('change',async e=>{
  const files=[...(e.target.files||[])];
  if(!files.length)return;
  const errors=[];let read=0,updated=0;
  try{
    if(!hasSearched)throw new Error('Effectuez une recherche avant de réimporter les choix.');
    busy(true);
    for(const file of files.slice(0,100)){
      try{
        if(!/\.xlsx$/i.test(file.name)||file.size>SITE_FILE_SIZE)
          throw new Error('Excel .xlsx requis (5 Mo maximum).');
        const result=await readDecisions(excelReady(),await file.arrayBuffer(),participants,plans);
        read++;updated+=Object.values(result.choices).reduce((n,obj)=>n+Object.keys(obj).length,0);
        for(const [id,obj] of Object.entries(result.choices))choices[id]={...(choices[id]||{}),...obj};
        errors.push(...result.warnings.map(x=>file.name+' : '+x));
      }catch(error){errors.push(file.name+' : '+error.message);}
    }
    msg($('reply-status'),read+' fichier(s) lu(s), '+updated+
      ' choix accepté(s).'+(errors.length?' Vérifications : '+errors.slice(0,6).join(' / '):''),Boolean(errors.length));
    if(read)status('Réponses consolidées. Exportez « Suivi des réservations actualisé ».'),
      renderIndividualButtons(readEvent());
  }catch(error){msg($('reply-status'),error.message,true);}
  finally{busy(false);e.target.value='';}
});

/** One active wizard screen and one main footer action, never a long scrolling form. */
const screenIds=['etape-1','etape-2','etape-3','etape-4'];
const screenTitles=['Événement','Voyageurs','Trajets','Liens'];
function showStep(number,{focus=true,save=true}={}){
  activeStep=Math.max(1,Math.min(4,number));
  currentView='wizard';
  $('wizard-shell').hidden=false;
  $('wizard-shell').dataset.step=String(activeStep);
  $('reply-screen').hidden=true;
  screenIds.forEach((id,i)=>{$(id).hidden=i!==activeStep-1;});
  $('step-counter').textContent='Étape '+activeStep+' sur 4';
  $('step-label').textContent=screenTitles[activeStep-1];
  $('step-progress').setAttribute('aria-valuenow',String(activeStep));
  $('step-progress-fill').style.width=activeStep*25+'%';
  [...document.querySelectorAll('.progress-dots span')].forEach((dot,i)=>{
    dot.classList.toggle('current',i===activeStep-1);
    dot.classList.toggle('done',i<activeStep-1);
  });
  updateButtons();
  if(save)scheduleDraft();
  if(focus)$(screenIds[activeStep-1]).querySelector('h1')?.focus?.();
  window.scrollTo({top:0,behavior:'instant'});
}
function showReplies(){
  updateRepliesUI();
  currentView='replies';
  $('wizard-shell').hidden=true;
  $('reply-screen').hidden=false;
  toggleHelp(false,{focus:false});
  $('replies-heading').setAttribute('tabindex','-1');
  $('replies-heading').focus();
  window.scrollTo({top:0,behavior:'instant'});
}
function validateStep(){
  if(activeStep===1){
    readEvent();
  }else if(activeStep===2){
    if(!participants.length)throw new Error('Ajoutez au moins un voyageur.');
  }else if(activeStep===3){
    if(!hasSearched)throw new Error('Lancez la recherche avant de continuer.');
  }
}
$('wizard-next').addEventListener('click',()=>{
  try{
    validateStep();
    if(activeStep<4)showStep(activeStep+1);
    status('');
  }catch(error){
    status(error.message,true);
    const field=activeStep===1?
      ($('event-title').value.trim()?$('event-destination'):$('event-title')):
      null;
    field?.focus();
  }
});
$('wizard-back').addEventListener('click',()=>{if(activeStep>1)showStep(activeStep-1);});
$('clear-saved-draft').addEventListener('click',()=>{
  if(!confirm('Créer un nouvel événement ? Le brouillon actuel sera remplacé, mais vos dossiers déjà créés seront conservés.'))return;
  if(!discardCurrentDraft()){status('Impossible d’effacer le brouillon dans ce navigateur.',true);return;}
  location.assign('./events.html?new=1');
});
$('menu-event').addEventListener('click',()=>{
  toggleHelp(false,{focus:false});
  showStep(activeStep);
});


$('back-to-wizard').addEventListener('click',()=>showStep(activeStep));

function toggleHelp(show,{focus=true}={}){
  const drawer=$('help-drawer');
  const backdrop=$('help-backdrop');
  drawer.setAttribute('aria-hidden',String(!show));
  drawer.inert=!show;
  drawer.classList.toggle('open',show);
  backdrop.hidden=!show;
  document.body.classList.toggle('drawer-active',show);
  $('help-open').setAttribute('aria-expanded',String(show));
  if(focus){if(show)drawer.focus();else $('help-open').focus();}
}
$('help-open').addEventListener('click',()=>toggleHelp($('help-drawer').getAttribute('aria-hidden')==='true'));
$('help-close').addEventListener('click',()=>toggleHelp(false));
$('help-backdrop').addEventListener('click',()=>toggleHelp(false));
showStep(1,{focus:false,save:false});
document.addEventListener('keydown',event=>{if(event.key==='Escape'&&$('help-drawer').classList.contains('open'))toggleHelp(false);});
init();
