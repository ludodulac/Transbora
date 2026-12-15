import {appendRailCard,RAIL_CARD_LIMIT,searchRailCards} from './rail-card-catalog.mjs';

export function attachRailCardPicker(root){
 const details=root.querySelector('details'),field=root.querySelector('[data-card-names]');
 const search=root.querySelector('[data-card-search]'),select=root.querySelector('[data-card-select]');
 const add=root.querySelector('[data-card-add]'),other=root.querySelector('[data-card-other]');
 const status=root.querySelector('[data-card-status]');
 const doc=root.ownerDocument, {Option,Event}=doc.defaultView;
 function render(){
  const previous=select.value;
  select.replaceChildren(new Option('Sélectionner…',''));
  for(const [name,,cards] of searchRailCards(search.value)){
   const group=doc.createElement('optgroup');group.label=name;
   for(const card of cards)group.append(new Option(card,card));
   select.append(group);
  }
  if([...select.options].some(option=>option.value===previous))select.value=previous;
  add.disabled=!select.value;
  status.textContent=select.options.length===1?'Aucune carte trouvée. Choisis « Autre » pour saisir son nom.':'';
 }
 search.addEventListener('input',render);
 search.addEventListener('keydown',event=>{if(event.key==='Enter')event.preventDefault();});
 select.addEventListener('change',()=>{add.disabled=!select.value;});
 add.addEventListener('click',()=>{
  if(!select.value)return;
  const next=appendRailCard(field.value,select.value);
  if(next.length>RAIL_CARD_LIMIT){status.textContent='Limite de 240 caractères atteinte. Retire un nom avant d’ajouter une carte.';return;}
  if(next===field.value){status.textContent='Cette carte est déjà notée.';return;}
  field.value=next;
  field.dispatchEvent(new Event('input',{bubbles:true}));
  status.textContent=select.value+' ajoutée.';
 });
 other.addEventListener('click',()=>{field.focus();field.setSelectionRange(field.value.length,field.value.length);});
 root.closest('form').addEventListener('reset',()=>{search.value='';select.value='';details.open=false;render();});
 render();
}
