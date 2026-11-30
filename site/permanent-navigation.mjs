// Pure navigation model. Existing panel identifiers remain stable.
export const SPACES = Object.freeze([
  {id:'people',label:'Artistes',panels:['people']},
  {id:'travels',label:'Trajets',panels:['travels','search']},
  {id:'events',label:'Événements',panels:['events']},
  {id:'followup',label:'Suivi',panels:['answers','bookings']},
  {id:'month',label:'Mois',panels:['overview','budget']}
].map(s=>Object.freeze({...s,panels:Object.freeze(s.panels)})));
export const TOOLS=Object.freeze(['notes','team']);
export function spaceForPanel(panel){
  return SPACES.find(s=>s.panels.includes(panel))?.id ?? null;
}
export function createNavigation(initial='events'){
  const memory=Object.fromEntries(SPACES.map(s=>[s.id,s.panels[0]]));
  let panel='events',space='events';
  function select(next){
    const parent=spaceForPanel(next);
    if(!parent&&!TOOLS.includes(next))return false;
    panel=next;
    if(parent){space=parent;memory[parent]=next;}
    return true;
  }
  select(initial);
  return Object.freeze({
    select,
    open(id){return Object.hasOwn(memory,id)?select(memory[id]):false;},
    closeTool(){return select(memory[space]);},
    snapshot(){return {panel,space,tool:TOOLS.includes(panel)?panel:null,memory:{...memory}};}
  });
}
