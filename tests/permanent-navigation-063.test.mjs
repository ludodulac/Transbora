import test from 'node:test';
import assert from 'node:assert/strict';
import {SPACES,TOOLS,spaceForPanel,createNavigation} from '../site/permanent-navigation.mjs';
test('five stable spaces cover all ordinary panels exactly once',()=>{
 assert.deepEqual(SPACES.map(s=>s.id),['people','travels','events','followup','month']);
 const panels=SPACES.flatMap(s=>s.panels);
 assert.equal(new Set(panels).size,panels.length);
 assert.deepEqual([...panels,...TOOLS].sort(),['people','travels','search','events','answers','bookings','overview','budget','notes','team'].sort());
 assert.equal(spaceForPanel('search'),'travels');
});
test('switching spaces remembers the last local panel',()=>{
 const nav=createNavigation();
 assert.equal(nav.snapshot().panel,'events');
 nav.select('bookings');nav.open('people');nav.open('followup');
 assert.equal(nav.snapshot().panel,'bookings');
 nav.select('search');nav.open('events');nav.open('travels');
 assert.equal(nav.snapshot().panel,'search');
});
test('transverse tools preserve the previous space and invalid routes do not mutate',()=>{
 const nav=createNavigation('budget');
 nav.select('notes');assert.equal(nav.snapshot().space,'month');
 assert.equal(nav.snapshot().tool,'notes');
 nav.closeTool();assert.equal(nav.snapshot().panel,'budget');
 const before=nav.snapshot();assert.equal(nav.select('unknown'),false);
 assert.equal(nav.open('unknown'),false);assert.deepEqual(nav.snapshot(),before);
});
test('snapshots cannot mutate internal memory',()=>{
 const nav=createNavigation();nav.snapshot().memory.followup='invalid';
 nav.open('followup');assert.equal(nav.snapshot().panel,'answers');
});
