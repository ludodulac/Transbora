import test from 'node:test';
import assert from 'node:assert/strict';
import {parseEventTime} from '../site/event-time-input.mjs';

test('desktop time accepts exact minutes, optional leading zero and French hour separator',()=>{
  for(const [text,time] of [['17:03','17:03'],['8:07','08:07'],['9 h 30','09:30'],['00:00','00:00'],['23:59','23:59']])
    assert.equal(parseEventTime(text),time);
  for(const text of ['24:00','17:60','a:07','17:3','17','',null])
    assert.equal(parseEventTime(text),'');
});
