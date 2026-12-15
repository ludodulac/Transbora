/** A 24-hour keyboard entry and a click-only alternative; touch keeps its native picker. */
export function parseEventTime(value){
  const match=String(value??'').trim().match(/^(\d{1,2})\s*[:h]\s*(\d{2})$/i);
  if(!match||Number(match[1])>23||Number(match[2])>59)return '';
  return match[1].padStart(2,'0')+':'+match[2];
}

const pad=value=>String(value).padStart(2,'0');

const range=(count,step=1)=>Array.from({length:count},(_,index)=>index*step);

function createChoices(doc,legend,values,{columns,dial=false,quarters=false},onSelect){
  const group=doc.createElement('fieldset');
  const label=doc.createElement('legend');
  label.textContent=legend;
  const grid=doc.createElement('div');
  grid.className=dial?'event-clock-dial':'event-clock-grid';
  if(!dial)grid.style.setProperty('--clock-columns',columns);
  const buttons=values.map((value,index)=>{
    const button=doc.createElement('button');
    button.type='button';
    button.textContent=pad(value);
    if(quarters&&value%15===0)button.classList.add('event-clock-quarter');
    if(dial){
      const angle=(index%12)*Math.PI/6;
      const radius=index<12?42:26;
      button.style.setProperty('--clock-x',`${50+radius*Math.sin(angle)}%`);
      button.style.setProperty('--clock-y',`${50-radius*Math.cos(angle)}%`);
    }
    button.addEventListener('click',()=>onSelect(value));
    grid.append(button);
    return button;
  });
  const tabStop=index=>{
    for(const [i,button] of buttons.entries())button.tabIndex=i===index?0:-1;
  };
  grid.addEventListener('keydown',event=>{
    const current=buttons.indexOf(event.target);
    if(current<0)return;
    const target={
      ArrowLeft:current-1,ArrowRight:current+1,
      ArrowUp:current-columns,ArrowDown:current+columns,Home:0,End:buttons.length-1
    }[event.key];
    if(!Number.isInteger(target))return;
    event.preventDefault();
    const next=Math.max(0,Math.min(buttons.length-1,target));
    tabStop(next);
    buttons[next].focus();
  });
  group.append(label,grid);
  return {group,select(value){
    const index=values.indexOf(value);
    for(const [i,button] of buttons.entries())button.setAttribute('aria-pressed',String(i===index));
    tabStop(index>=0?index:Math.max(0,values.findLastIndex(candidate=>candidate<=value)));
  }};
}

function createClock(doc){
  const dialog=doc.createElement('dialog');
  // Manual entry remains available if a browser does not support dialogs.
  if(typeof dialog.showModal!=='function')return null;
  dialog.className='event-clock';
  dialog.id='event-time-chooser';
  dialog.setAttribute('aria-labelledby','event-clock-title');
  dialog.innerHTML='<header><h2 id="event-clock-title"></h2><output aria-label="Heure choisie" aria-live="polite"></output></header><footer><button type="button" class="secondary">Annuler</button><button type="button" class="primary">Utiliser cette heure</button></footer>';
  const title=dialog.querySelector('h2'),output=dialog.querySelector('output');
  const footer=dialog.querySelector('footer');
  const cancel=dialog.querySelector('.secondary'),apply=dialog.querySelector('.primary');
  let activeField=null,opener=null,hour=0,minute=0;
  const time=()=>pad(hour)+':'+pad(minute);
  const update=()=>{
    hours.select(hour);
    minutes.select(minute);
    exact.select(minute);
    output.value=time();
  };
  const setMinute=index=>{minute=index;update();};
  const hours=createChoices(doc,'Heures',range(24),{columns:12,dial:true},index=>{hour=index;update();});
  const minutes=createChoices(doc,'Minutes',range(12,5),{columns:3,dial:true,quarters:true},setMinute);
  const exact=createChoices(doc,'Minutes à l’unité',range(60),{columns:10,quarters:true},setMinute);
  const dials=doc.createElement('div');
  dials.className='event-clock-dials';
  dials.append(hours.group,minutes.group);
  const more=doc.createElement('details');
  const summary=doc.createElement('summary');
  summary.textContent='Toutes les minutes';
  more.append(summary,exact.group);
  footer.before(dials,more);
  cancel.addEventListener('click',()=>dialog.close());
  apply.addEventListener('click',()=>{
    if(activeField.value!==time()){
      activeField.value=time();
      activeField.dispatchEvent(new doc.defaultView.Event('input',{bubbles:true}));
      activeField.dispatchEvent(new doc.defaultView.Event('change',{bubbles:true}));
    }
    dialog.close();
  });
  dialog.addEventListener('close',()=>opener?.focus());
  doc.body.append(dialog);
  return {open(field,trigger,label){
    activeField=field;
    opener=trigger;
    title.textContent=label;
    more.open=false;
    [hour,minute]=(parseEventTime(field.value)||'00:00').split(':').map(Number);
    update();
    dialog.showModal();
  }};
}

const clocks=new WeakMap();
export function enableDesktopEventTimes(fields,desktop){
  if(!desktop||!fields.length)return;
  const doc=fields[0].ownerDocument;
  if(!clocks.has(doc))clocks.set(doc,createClock(doc));
  const clock=clocks.get(doc);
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
    const label=field.closest('label');
    if(!clock||!label)continue;
    const title=field.closest('.date-group')?.querySelector('.field-group-label')?.textContent||label.dataset.timeLabel;
    const name=title?'Choisir l’heure : '+title:'Choisir l’heure';
    const wrapper=doc.createElement('div');
    wrapper.className='event-time-field';
    const controls=doc.createElement('div');
    controls.className='event-time-controls';
    const trigger=doc.createElement('button');
    trigger.type='button';
    trigger.className='secondary event-time-trigger';
    trigger.textContent='Choisir';
    trigger.setAttribute('aria-label',name);
    trigger.setAttribute('aria-haspopup','dialog');
    trigger.setAttribute('aria-controls','event-time-chooser');
    trigger.addEventListener('click',()=>clock.open(field,trigger,name));
    label.htmlFor=field.id;
    label.before(wrapper);
    wrapper.append(label,controls);
    controls.append(field,trigger);
  }
}
