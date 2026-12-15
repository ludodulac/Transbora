import {inPersonalSpace,leavePersonalSpace,personalLink,startPersonalSpace,verifyPersonalSpace} from './personal-space.mjs';
const $=id=>document.getElementById(id);
const status=$('personal-status'),create=$('personal-create'),actions=$('personal-actions'),navigation=$('home-navigation');
async function refresh(){
 if(!inPersonalSpace()){create.disabled=false;return;}
 create.hidden=true;navigation.inert=true;
 status.textContent='Ouverture de ton espace personnel…';
 try{
  await verifyPersonalSpace();
  actions.hidden=false;$('personal-close').hidden=false;navigation.inert=false;
  status.textContent='Espace personnel ouvert. Garde son adresse pour le retrouver ailleurs.';
 }catch(error){
  $('personal-close').hidden=false;
  status.textContent=error.message+' Tu peux revenir à l’espace sans synchronisation.';
 }
}
create.onclick=async()=>{
 create.disabled=true;status.textContent='Création de ton adresse…';
 try{const link=await startPersonalSpace();history.replaceState({},'',link);window.dispatchEvent(new Event('transbora:space-change'));await refresh();}
 catch(error){status.textContent=error.message;create.disabled=false;}
};
$('personal-copy').onclick=async()=>{
 const url=personalLink();
 try{await navigator.clipboard.writeText(url);status.textContent='Adresse personnelle copiée. Garde-la pour toi ou pour la personne qui utilisera l’outil.';}
 catch{window.prompt('Copie et garde cette adresse personnelle :',url);}
};
$('personal-close').onclick=()=>{
 leavePersonalSpace();
 location.replace(new URL('./index.html',location.href));
};
void refresh();
