import test from 'node:test';
import assert from 'node:assert/strict';
import {eventTraveler} from '../site/event-participant-register.mjs';

test('trip snapshot leaves contacts, cards and private notes in the participant register',()=>{
 const record={name:'Anne Marie Dupont',first:'Anne Marie',last:'Dupont',departure:' Brest ',
  reductionCards:'Carte Avantage',phone:'123',email:'private@example.org',preferences:'Private'};
 assert.deepEqual(eventTraveler(record),{first:'Anne Marie',last:'Dupont',departure:'Brest',
  outwardDate:'',returnDate:'',notes:''});
 assert.deepEqual(eventTraveler({name:'Jean de La Fontaine',departure:'Brest'}),{
  first:'',last:'Jean de La Fontaine',departure:'Brest',outwardDate:'',returnDate:'',notes:''
 });
});
