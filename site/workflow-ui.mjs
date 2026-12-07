/** Organizer dashboard presentation helpers. Never mutate the dossier. */
export function travelState(p){
  let pending=0,review=0,toBuy=0,tickets=0,total=0,answers=0;
  let changed=false;
  for(const dir of ['A','R']){
    const booking=p.booking?.[dir];
    if(!p.options?.[dir]?.length){
      if(booking){review++;changed=true;}
      continue;
    }
    total++;
    const answer=p.answer?.[dir];
    const valid=p.options[dir].some(item=>item.id===answer);
    if(valid||answer==='NONE')answers++;
    if(booking&&(!valid||booking.optionId!==answer)){review++;changed=true;}
    else if(answer==='NONE')review++;
    else if(!valid)pending++;
    else if(booking)tickets++;
    else toBuy++;
  }
  const onsite=Boolean(p.onsite?.A||p.onsite?.R);
  const state=review?'review':toBuy?'buy':pending?'pending':tickets?'ready':onsite?'onsite':'missing';
  const label={review:'À vérifier',buy:'À réserver',pending:'Réponse attendue',ready:'Billets achetés',
    onsite:'Sur place',missing:'Aucun trajet'}[state];
  return {state,label,pending,review,toBuy,tickets,total,answers,changed,
    rank:{review:0,buy:1,pending:2,missing:3,ready:4,onsite:5}[state]};
}

export function linkMessage({title,first,url,collective=false,reminder=false}){
  const greeting=first&&!collective?'Bonjour '+first+',':'Bonjour,';
  const subject=collective?'les choix de trajet du groupe':'vos choix de trajet';
  return [greeting,'',reminder?
    'Petit rappel pour « '+title+' » : pourriez-vous confirmer '+subject+' ?':
    'Pour « '+title+' », merci d’indiquer '+subject+' via ce lien :',
    url,'', 'Aucun billet n’est réservé par ce formulaire. Merci !'].join('\n');
}

export function parisCalendarDate(now=new Date()){
  const parts=new Intl.DateTimeFormat('fr-CA',{timeZone:'Europe/Paris',
    year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now);
  return ['year','month','day'].map(t=>parts.find(p=>p.type===t)?.value).join('-');
}

export function eventBuckets(data,today=parisCalendarDate()){
  const end=x=>x.endDate||x.startDate||'';
  const start=x=>x.startDate||x.endDate||'';
  return {
    active:data.filter(x=>end(x)>=today).sort((a,b)=>start(a).localeCompare(start(b))),
    finished:data.filter(x=>end(x)<today).sort((a,b)=>end(b).localeCompare(end(a)))
  };
}
