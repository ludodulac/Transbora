import {applyTransfer,captureLocal,previewTransfer,transferLimit} from './transfer-local.mjs';
const $=id=>document.getElementById(id);
let source=null;
$('backup').onclick=()=>{
  const data=JSON.stringify(captureLocal(localStorage),null,2);
  const url=URL.createObjectURL(new Blob([data],{type:'application/json'}));
  const a=document.createElement('a');
  a.href=url;a.download='TRANSBORA-sauvegarde-navigateur-privee.json';
  document.body.append(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),2000);
};
$('upload').onchange=async()=>{
  source=null;$('apply').disabled=true;
  const file=$('upload').files[0];
  if(!file)return;
  try{
    if(file.size>transferLimit)throw new Error('Fichier trop volumineux.');
    const text=await file.text(),plan=previewTransfer(text,localStorage);
    $('info').textContent=plan.addCount+' dossier(s) à ajouter. '+
      (plan.retainDraft?'Un brouillon sera restauré.':plan.keptCurrentDraft?'Ton brouillon actuel est conservé.':
       plan.expired?'Le brouillon sauvegardé a expiré.':'Aucun brouillon à restaurer.');
    source=text;
    $('apply').disabled=!(plan.addCount||plan.retainDraft);
  }catch(e){$('info').textContent=e instanceof SyntaxError?'Fichier JSON invalide.':e.message;}
};
$('apply').onclick=()=>{
  if(!source)return;
  try{
    applyTransfer(localStorage,previewTransfer(source,localStorage));
    $('info').textContent='Import local terminé. Rien n’a été envoyé.';
  }catch{$('info').textContent='Import local impossible. Garde le fichier de sauvegarde.';}
  source=null;$('apply').disabled=true;
};
