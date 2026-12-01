import test from 'node:test';
import assert from 'node:assert/strict';
import {monthLedger} from '../site/organizer-monthly.mjs';
import {monthlyHtml} from '../site/organizer-monthly-export.mjs';
const data={people:[{id:'p',name:'Camille <Martin>'}],events:[{id:'e',title:'Festival & théâtre',startDate:'2026-12-18'}],participations:[{id:'part',personId:'p',eventId:'e'}],needs:[{id:'n',participationId:'part',direction:'A',targetDate:'2026-12-18',targetTime:'15:00',origin:'Brest',destination:'Bordeaux'},{id:'local',participationId:'part',direction:'A',mode:'walking',targetDate:'2026-12-18',targetTime:'16:00',origin:'Gare',destination:'Hôtel'}],options:[{id:'o',participationId:'part',direction:'A',travelDate:'2026-12-18',legs:[{from:'Brest',to:'Bordeaux',departure:'08:00',arrival:'14:00'}]}],choices:[],bookings:[]};
test('legacy rail proposal suppresses only the unambiguous matching rail need',()=>{
 const r=monthLedger(data,'2026-12');
 assert.equal(r.rows.length,2);
 assert.equal(r.summary.pending,0);
 assert.equal(r.summary.travels,1);
 assert.equal(r.rows.find(x=>x.needId==='local').mode,'walking');
});
test('ambiguous legacy proposal does not suppress distinct rail needs',()=>{
 const r=monthLedger({...data,needs:[...data.needs,{...data.needs[0],id:'n2'}]},'2026-12');
 assert.equal(r.summary.pending,2);
});
test('offline dossier escapes artist and event names and has no external scripts',()=>{
 const html=monthlyHtml(monthLedger(data,'2026-12'));
 assert.match(html,/Camille &lt;Martin&gt;/);
 assert.match(html,/Festival &amp; théâtre/);
 assert.match(html,/<details/);
 assert.doesNotMatch(html,/<script|https?:\/\//i);
});
