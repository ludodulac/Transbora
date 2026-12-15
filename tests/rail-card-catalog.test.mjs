import test from 'node:test';
import assert from 'node:assert/strict';
import {appendRailCard,railCardGroups,searchRailCards} from '../site/rail-card-catalog.mjs';

test('rail card search uses product and region, ignoring case and accents',()=>{
 assert.ok(searchRailCards('TER bretagne scolaire')[0][2].includes('BreizhGo Scolaire +'));
 assert.ok(searchRailCards('Remi liberte senior')[0][2].includes('Carte Rémi Liberté Senior'));
 assert.deepEqual(searchRailCards('Voyage fictif'),[]);
 assert.ok(railCardGroups.every(([,source])=>/^https:\/\//.test(source)));
});

test('adding cards preserves old labels and works with older separators',()=>{
 const previous='Carte région inconnue; Ancienne carte A, Carte Liberté';
 assert.equal(appendRailCard(previous,'Carte Liberté'),previous);
 assert.equal(appendRailCard(previous,'Carte Fluo'),previous+'; Carte Fluo');
});
