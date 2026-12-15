/** A desktop keyboard shortcut; touch devices retain their native time picker. */
export function parseEventTime(value){
  const match=String(value??'').trim().match(/^(\d{1,2})\s*[:h]\s*(\d{2})$/i);
  if(!match||Number(match[1])>23||Number(match[2])>59)return '';
  return match[1].padStart(2,'0')+':'+match[2];
}

export function enableDesktopEventTimes(fields,desktop){
  if(!desktop)return;
  for(const field of fields){
    field.type='text';
    field.autocomplete='off';
    field.spellcheck=false;
    field.placeholder='HH:MM';
    field.maxLength=8;
    field.title='Saisissez l’heure au format 24 h, par exemple 17:03.';
    field.addEventListener('change',()=>{
      const time=parseEventTime(field.value);
      if(time)field.value=time;
    },{capture:true});
  }
}
