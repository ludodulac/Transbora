import {refreshDraftLinks} from './draft-navigation.mjs';

const destinations=[
 ['Accueil','./index.html'],
 ['Reprendre le brouillon','./events.html?resume=1'],
 ['Nouvel événement','./events.html?new=1'],
 ['Mes événements','./mes-evenements.html'],
 ['Participants','./participants.html'],
 ['Recherche rapide','./recherche.html']
];
const menu=document.querySelector('[data-organizer-menu]');
if(menu){
 const summary=document.createElement('summary');summary.textContent='☰ Menu';summary.setAttribute('aria-label','Ouvrir le menu');
 const nav=document.createElement('nav');nav.setAttribute('aria-label','Navigation principale');
 for(const [text,href] of destinations){
  const link=document.createElement('a');link.textContent=text;link.href=href;
  if(href.includes('?resume=1')){link.dataset.draftResume='';link.hidden=true;}
  nav.append(link);
 }
 menu.append(summary,nav);menu.hidden=false;refreshDraftLinks();
 document.addEventListener('click',event=>{if(menu.open&&!menu.contains(event.target))menu.open=false;});
 menu.addEventListener('keydown',event=>{
  if(event.key!=='Escape'||!menu.open)return;
  menu.open=false;summary.focus();
 });
}
