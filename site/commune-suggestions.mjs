const API='https://geo.api.gouv.fr/communes';
const FIELDS='nom,code,codesPostaux,departement,centre';
const fold=v=>String(v||'').trim().normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
const alphaCount=v=>(v.match(/\p{L}/gu)||[]).length;

export function communeURL(text){
 const q=fold(text).replace(/\s+/g,' ');
 const url=new URL(API);
 if(/^\d{5}$/.test(q))url.searchParams.set('codePostal',q);
 else if(alphaCount(q)>=2&&/^[\p{L} .’'\-]{2,100}$/u.test(q))url.searchParams.set('nom',q);
 else return null;
 url.searchParams.set('fields',FIELDS);
 url.searchParams.set('boost','population');
 url.searchParams.set('limit','14');
 return url;
}
export function normalizeCommune(value){
 if(!value||typeof value.name!=='string'||!value.name.trim()||
  !/^(?:\d{5}|2[AB]\d{3})$/.test(value.code||''))return null;
 const {latitude,longitude}=value;
 return {
  name:value.name.slice(0,120),code:value.code,
  postalCodes:[...new Set((Array.isArray(value.postalCodes)?value.postalCodes:[]).filter(p=>typeof p==='string'&&/^\d{5}$/.test(p)))],
  department:String(value.department||'').slice(0,100),departmentCode:String(value.departmentCode||'').slice(0,3),
  latitude:Number.isFinite(latitude)&&Math.abs(latitude)<=90?latitude:null,
  longitude:Number.isFinite(longitude)&&Math.abs(longitude)<=180?longitude:null
 };
}
export async function searchCommunes(text,{signal,fetcher=globalThis.fetch}={}){
 const url=communeURL(text);if(!url)return [];
 const response=await fetcher(url,{signal,credentials:'omit',referrerPolicy:'no-referrer'});
 if(!response.ok)throw Error('Communes indisponibles');
 const records=await response.json();
 if(!Array.isArray(records))throw Error('Réponse communes invalide');
 const byCode=new Map();
 for(const r of records){
  const coords=r?.centre?.type==='Point'?r.centre.coordinates:null;
  const place=normalizeCommune({name:r?.nom,code:r?.code,postalCodes:r?.codesPostaux,
   department:r?.departement?.nom,departmentCode:r?.departement?.code,
   longitude:coords?.[0],latitude:coords?.[1]});
  if(place&&!byCode.has(place.code))byCode.set(place.code,place);
 }
 return [...byCode.values()].sort((a,b)=>Number(fold(b.name)===fold(text))-Number(fold(a.name)===fold(text)));
}
function communeDetails(place){
 return [place.postalCodes.join(', '),[place.department,place.departmentCode&&'('+place.departmentCode+')'].filter(Boolean).join(' ')].filter(Boolean).join(' · ');
}

// One visible list for touch, mouse and the keyboard, independent of GTFS data.
export function attachCommuneInput({input,list,status,stationMatches=()=>[],onSelect=()=>{},lookup=searchCommunes,delay=170}){
 const doc=input.ownerDocument;
 let selected=null,rows=[],active=-1,timer,request;
 const clearRequest=()=>{clearTimeout(timer);request?.abort();request=null};
 const clearList=()=>{
  rows=[];active=-1;list.replaceChildren();list.hidden=true;
  input.setAttribute('aria-expanded','false');input.removeAttribute('aria-activedescendant');
 };
 function close(){clearRequest();clearList();status.textContent=selected?communeDetails(selected):''}
 function choose(row){
  selected=row.place||null;input.value=row.name;
  close();onSelect(selected);
 }
 function move(index){
  active=index;
  for(let i=0;i<list.children.length;i++)list.children[i].setAttribute('aria-selected',String(i===active));
  const option=list.children[index];
  input.setAttribute('aria-activedescendant',option.id);
  option.scrollIntoView?.({block:'nearest'});
 }
 function render(items,message=''){
  clearList();rows=items;
  for(const [index,row] of rows.entries()){
   const option=doc.createElement('li'),main=doc.createElement('strong'),meta=doc.createElement('small');
   option.id=list.id+'-'+index;option.setAttribute('role','option');option.setAttribute('aria-selected','false');
   main.textContent=row.name;meta.textContent=row.place?communeDetails(row.place):'Gare / arrêt';
   option.append(main,meta);
   option.addEventListener('pointerdown',e=>{if(e.pointerType==='mouse')e.preventDefault()});
   option.addEventListener('click',()=>choose(row));list.append(option);
  }
  list.hidden=!rows.length;input.setAttribute('aria-expanded',String(rows.length>0));
  status.textContent=message;
 }
 function queue(){
  close();
  const value=input.value.trim(),url=communeURL(value);
  if(!url||selected)return;
  timer=setTimeout(async()=>{
   const current=new AbortController();request=current;
   const limit=setTimeout(()=>current.abort(),6000);
   let places=[],failed=false;
   try{places=await lookup(value,{signal:current.signal})}catch{failed=true}
   finally{clearTimeout(limit)}
   if(request!==current||input.value.trim()!==value)return;
   request=null;
   const stations=stationMatches(value).filter(s=>s.kind==='arrêt'&&!places.some(p=>fold(p.name)===fold(s.value))).slice(0,4)
    .map(s=>({name:s.value}));
   const items=[...places.map(place=>({name:place.name,place})),...stations];
   render(items,failed?'Communes indisponibles. Vous pouvez saisir le lieu à la main.':
    items.length?'':'Aucune suggestion. Vous pouvez saisir le lieu à la main.');
  },delay);
 }
 input.addEventListener('input',event=>{selected=null;if(!event.isComposing)queue()});
 input.addEventListener('compositionend',queue);
 input.addEventListener('focus',queue);
 input.addEventListener('keydown',event=>{
  if(event.key==='Tab'){close();return}
  if(event.key==='Escape'){if(!list.hidden)event.preventDefault();close();return}
  if(!rows.length)return;
  if(event.key==='ArrowDown'||event.key==='ArrowUp'){
   event.preventDefault();
   const step=event.key==='ArrowDown'?1:-1;
   move((active<0?(step===1?0:rows.length-1):active+step+rows.length)%rows.length);
  }else if(event.key==='Enter'&&active>=0){event.preventDefault();choose(rows[active])}
 });
 doc.addEventListener('pointerdown',event=>{if(event.target!==input&&!list.contains(event.target))close()});
 return {
  get selection(){return selected?.name===input.value.trim()?selected:null},
  restore(value){selected=normalizeCommune(value);if(selected?.name!==input.value.trim())selected=null;close()}
 };
}
