import test from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import {enableDesktopEventTimes,parseEventTime} from '../site/event-time-input.mjs';

test('desktop time accepts exact minutes, optional leading zero and French hour separator',()=>{
  for(const [text,time] of [['17:03','17:03'],['8:07','08:07'],['9 h 30','09:30'],['00:00','00:00'],['23:59','23:59']])
    assert.equal(parseEventTime(text),time);
  for(const text of ['24:00','17:60','a:07','17:3','17','',null])
    assert.equal(parseEventTime(text),'');
});

test('desktop dials emphasize quarters, retain exact minutes and commit only on confirmation',()=>{
  const {window}=new JSDOM('<label>Heure<input id="time" type="time" value="10:27"></label>');
  const {document}=window;
  // JSDOM does not implement modal interaction; Chromium covers it end-to-end.
  window.HTMLDialogElement.prototype.showModal=function(){this.open=true;};
  window.HTMLDialogElement.prototype.close=function(){this.open=false;};
  const field=document.getElementById('time');
  const changes=[];
  field.addEventListener('change',()=>changes.push(field.value));
  enableDesktopEventTimes([field],true);
  const trigger=document.querySelector('.event-time-trigger');
  trigger.click();
  const clock=document.querySelector('dialog');
  assert.equal(clock.open,true);
  const [hours,minutes,exact]=clock.querySelectorAll('fieldset');
  const more=exact.closest('details');
  assert.equal(hours.querySelectorAll('button').length,24);
  assert.equal(minutes.querySelectorAll('button').length,12);
  assert.deepEqual([...minutes.querySelectorAll('.event-clock-quarter')].map(button=>button.textContent),['00','15','30','45']);
  assert.equal(exact.querySelectorAll('button').length,60);
  assert.equal(exact.querySelector('[aria-pressed=true]').textContent,'27');
  assert.equal(more.open,false);
  minutes.querySelectorAll('button')[3].click();
  assert.equal(clock.querySelector('output').value,'10:15');
  assert.equal(exact.querySelector('[aria-pressed=true]').textContent,'15');
  hours.querySelectorAll('button')[23].click();
  more.open=true;
  exact.querySelectorAll('button')[59].click();
  assert.equal(field.value,'10:27');
  assert.equal(clock.querySelector('output').value,'23:59');
  clock.querySelector('.primary').click();
  assert.equal(field.value,'23:59');
  assert.deepEqual(changes,['23:59']);
  trigger.click();
  assert.equal(more.open,false);
  hours.querySelectorAll('button')[0].click();
  clock.querySelector('.secondary').click();
  assert.equal(field.value,'23:59');
  assert.deepEqual(changes,['23:59']);
  window.close();
});
