import test from 'node:test';
import assert from 'node:assert/strict';
import ExcelJS from 'exceljs';
import {cleanExtraTrip,savedExtraTrips} from '../site/event-extra-trips.mjs';
import {planEvent} from '../site/event-planner.mjs';
import {saveDraft,restoreDraft} from '../site/event-draft.mjs';
import {buildChoicePeople} from '../site/native-choices.mjs';
import {buildIndividual,buildOrganizer,readDecisions,bytes} from '../site/excel-exports.mjs';

const date='2026-12-29';
const secondDay='2026-12-30';
const rows=[
 [0,1,7,9,'all-main'],[1,0,20,22,'return-main'],
 [1,2,7,8,'too-early'],[1,2,9,10,'out-1'],[1,2,10,11,'out-2'],
 [1,2,12,13,'out-3'],[1,2,17,19,'out-late'],
 [2,1,17,18,'back-early'],[2,1,19,20,'back-1'],[2,1,20,21,'back-2'],
 [2,1,21,22,'back-3']
];
const stationNames=['Brest','Rennes','Nantes'];
const feeds=[{source:{id:'fixture',label:'Horaires fictifs',mode:'rail'},data:{
 meta:{first:date,last:secondDay,timezone:'Europe/Paris'},
 stations:stationNames.map((name,i)=>['station-'+i,name,48,-2]),
 services:[Buffer.from([255]).toString('base64')],
 trips:rows.map(([from,to,d,a,id])=>[0,'Train','',id,[[from,d*3600,d*3600,1,0],[to,a*3600,a*3600,0,1]]])
}}];
const first={from:'Rennes',to:'Nantes',date:secondDay,earliest:'08:30',arriveBy:'13:00'};
const second={from:'Nantes',to:'Rennes',date:secondDay,earliest:'18:30',arriveBy:'22:00'};
const event={title:'Festival',destination:'Rennes',startDate:date,startTime:'11:00',
 endDate:secondDay,endTime:'17:00',arrivalMargin:60,departureMargin:60};
const people=[
 {id:'P-001',first:'Julie',last:'Exemple',departure:'Brest',extraTrips:[first,second]},
 {id:'P-002',first:'Alex',last:'Exemple',departure:'Brest'}
];

test('additional round trip is a pair of separately filtered requests on one traveler only',async()=>{
 const {plans}=await planEvent(event,people,feeds,{mode:'rail',connections:'auto',buffer:'very_cautious',maxOptions:3});
 const [withExtra,withoutExtra]=people.map(p=>plans.get(p.id));
 assert.deepEqual(withExtra.outward,withoutExtra.outward);
 assert.deepEqual(withExtra.returning,withoutExtra.returning);
 assert.equal(withoutExtra.extraTrips,undefined);
 assert.deepEqual(withExtra.extraTrips.map(t=>t.routes.map(r=>r.number)),
   [['out-1','out-2','out-3'],['back-1','back-2','back-3']]);
 const sent=buildChoicePeople(event,people,plans);
 assert.deepEqual(sent[0].extraTrips,[{id:'T1',from:'Rennes',to:'Nantes',date:secondDay},
  {id:'T2',from:'Nantes',to:'Rennes',date:secondDay}]);
 assert.equal(sent[1].extraTrips,undefined);
 assert.equal(sent[0].options.T1.length,3);
 assert.equal(sent[0].options.T2.length,3);
 const group=buildOrganizer(ExcelJS,event,people,plans);
 assert.equal(group.getWorksheet('Autres trajets').rowCount,14);
 const workbook=buildIndividual(ExcelJS,event,people[0],plans);
 const sheet=workbook.getWorksheet('Mes choix');
 const row=sheet.getRows(9,sheet.rowCount-8).find(row=>row.getCell(11).value==='T2');
 assert.match(row.getCell(2).value,/Nantes → Rennes/);
 row.getCell(1).value='X';
 const decisions=await readDecisions(ExcelJS,await bytes(workbook),people,plans);
 assert.deepEqual(decisions.choices,{'P-001':{T2:withExtra.extraTrips[1].routes[0].key}});
 assert.deepEqual(decisions.warnings,[]);
});

test('extras are stored separately and validated during draft restore',()=>{
 const map=new Map(),storage={getItem:k=>map.get(k),setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)};
 assert.equal(saveDraft(storage,{fields:{},participants:people,step:2}),true);
 assert.deepEqual(restoreDraft(storage).participants[0].extraTrips,[first,second]);
 assert.equal(restoreDraft(storage).participants[1].extraTrips,undefined);
 assert.equal(cleanExtraTrip({...first,earliest:'8h30'}).earliest,'08:30');
 assert.throws(()=>cleanExtraTrip({...first,to:'Rénnes'}),/différents/);
 assert.throws(()=>cleanExtraTrip({...first,arriveBy:'07:59'}),/doit suivre/);
 assert.equal(savedExtraTrips([first,{...first,date:'2026-02-29'},second]).length,2);
});
