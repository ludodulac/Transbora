import test from 'node:test';
import assert from 'node:assert/strict';
import {communeURL,searchCommunes} from '../site/commune-suggestions.mjs';
import {saveDraft,restoreDraft} from '../site/event-draft.mjs';

test('city lookup starts at two letters, folds accents, accepts complete postcodes and skips street addresses',()=>{
 assert.equal(communeURL('B'),null);
 assert.equal(communeURL('Br').searchParams.get('nom'),'br');
 assert.equal(communeURL('Évreux').searchParams.get('nom'),'evreux');
 assert.equal(communeURL('69100').searchParams.get('codePostal'),'69100');
 assert.equal(communeURL('6910'),null);
 assert.equal(communeURL('28 rue de la gare'),null);
});
test('homonyms stay separate by INSEE code and GeoJSON order becomes longitude/latitude',async()=>{
 const fetcher=async url=>{
  assert.equal(url.origin,'https://geo.api.gouv.fr');
  return {ok:true,json:async()=>[
   {nom:'Saint-Sauveur',code:'29262',codesPostaux:['29400'],departement:{nom:'Finistère',code:'29'},
    centre:{type:'Point',coordinates:[-4.01,48.42]}},
   {nom:'Saint-Sauveur',code:'60597',codesPostaux:['60320'],departement:{nom:'Oise',code:'60'}}
  ]};
 };
 const [a,b]=await searchCommunes('Saint-Sauveur',{fetcher});
 assert.deepEqual([a.code,a.department,a.postalCodes,a.longitude,a.latitude],['29262','Finistère',['29400'],-4.01,48.42]);
 assert.deepEqual([b.code,b.department,b.postalCodes,b.longitude,b.latitude],['60597','Oise',['60320'],null,null]);
});
test('commune coordinates are restored locally only while the matching place remains selected',()=>{
 let data=null;
 const storage={getItem:()=>data,setItem:(_,v)=>{data=v},removeItem:()=>{data=null}};
 const destinationCommune={name:'Villeurbanne',code:'69266',postalCodes:['69100'],department:'Rhône',departmentCode:'69',longitude:4.8898,latitude:45.7719};
 assert.ok(saveDraft(storage,{fields:{'event-destination':'Villeurbanne'},destinationCommune},1000));
 assert.deepEqual(restoreDraft(storage,1100).destinationCommune,destinationCommune);
 assert.ok(saveDraft(storage,{fields:{'event-destination':'Salle manuelle'},destinationCommune},1200));
 assert.equal(restoreDraft(storage,1300).destinationCommune,null);
});
