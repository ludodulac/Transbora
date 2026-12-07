import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {namespaces,collectBlobs,inspectSnapshot,fromJsonLines,toJsonLines,insertSql} from '../scripts/transbora-snapshot.mjs';

const records=namespaces.map((namespace,i)=>({namespace,key:'k/'+i+"'",payload:JSON.stringify({
  id:'étape-'+i,tokenDigest:'garde-ce-hachage',label:"Préserve l'apostrophe\net la date",
})}));
test('round trip preserves data, namespaces and keys without overwrite',()=>{
  const snapshot=fromJsonLines(toJsonLines(records.slice().reverse()));
  assert.equal(snapshot.sha256,inspectSnapshot(records).sha256);
  const db=new DatabaseSync(':memory:');
  db.exec('CREATE TABLE transbora_records(namespace TEXT,record_key TEXT,payload TEXT,PRIMARY KEY(namespace,record_key));');
  db.exec(insertSql(snapshot));
  assert.deepEqual(db.prepare('SELECT namespace,record_key AS key,payload FROM transbora_records ORDER BY namespace,record_key').all()
    .map(x=>({...x})),snapshot.records);
  assert.throws(()=>db.exec(insertSql(snapshot)),/UNIQUE/);
});

test('rejects alteration, duplicate keys and UTF-8 rows too large',()=>{
  assert.throws(()=>fromJsonLines(toJsonLines(records).replace('étape-0','étape-9')),/integrity/);
  assert.throws(()=>inspectSnapshot([records[0],records[0]]),/Duplicate/);
  assert.throws(()=>inspectSnapshot([{...records[0],payload:JSON.stringify('é'.repeat(1_000_000))}]),/Oversize/);
});

test('paged exact export fails if an object disappeared while reading',async()=>{
  const make=missing=>name=>({
    async *list(options){assert.equal(options.paginate,true);yield {blobs:[{key:'one'}]};yield {blobs:[{key:'two'}]};},
    async get(k,s){assert.equal(s.type,'text');return missing&&k==='two'?null:JSON.stringify({name,k});},
  });
  assert.equal((await collectBlobs(make(false))).records.length,10);
  await assert.rejects(collectBlobs(make(true)),/changed during/);
});
