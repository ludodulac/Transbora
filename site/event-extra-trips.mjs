import {isoDate,plain,normalize} from './events-model.mjs';
import {parseEventTime} from './event-time-input.mjs';

export const MAX_EXTRA_TRIPS=6;
export const extraTripId=index=>'T'+(index+1);
export const isExtraTripId=id=>/^T[1-6]$/.test(id);
export const extraTripLabel=(trip,index)=>'Trajet supplémentaire '+(index+1)+' : '+trip.from+' → '+trip.to;

/** Additional legs are single searches, independent of the event arrival and return. */
export function cleanExtraTrip(raw){
 const from=plain(raw?.from).slice(0,140),to=plain(raw?.to).slice(0,140);
 const date=isoDate(raw?.date),earliest=parseEventTime(raw?.earliest);
 const arriveBy=parseEventTime(raw?.arriveBy);
 if(from.length<3||to.length<3||normalize(from)===normalize(to))throw Error('Indiquez deux lieux différents.');
 if(!date||!earliest)throw Error('Indiquez la date et l’heure de départ au plus tôt.');
 if(raw?.arriveBy&&(!arriveBy||arriveBy<=earliest))throw Error('L’arrivée limite doit suivre le départ le même jour.');
 return {from,to,date,earliest,arriveBy};
}

export function savedExtraTrips(raw){
 if(!Array.isArray(raw))return [];
 const safe=[];
 for(const item of raw.slice(0,MAX_EXTRA_TRIPS)){
   try{safe.push(cleanExtraTrip(item));}catch{/* Ignore malformed draft rows. */}
 }
 return safe;
}

/** All saved links without extraTrips still use A/R and their original answer keys. */
export function choiceDirections(person,all=['Aller','Retour']){
 return [['A',all[0]],['R',all[1]],...(person.extraTrips||[]).map((trip,index)=>
   [trip.id,extraTripLabel(trip,index)])];
}
