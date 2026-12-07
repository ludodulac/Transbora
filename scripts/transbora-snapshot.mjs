/** Migration schema-preserving for private Blobs. No remote writes. */
import {createHash,timingSafeEqual} from 'node:crypto';
import {open,readFile,stat} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';

export const namespaces = Object.freeze([
  'transbora-event-records','transbora-private-links','transbora-choice-replies',
  'transbora-booking-states','transbora-organizer-private-v1',
]);
const acceptableBytes=1_900_000; // D1 row overhead left below max row size.
const compare=(a,b)=>a.namespace<b.namespace?-1:a.namespace>b.namespace?1:a.key<b.key?-1:a.key>b.key?1:0;
const hash=(raw)=>createHash('sha256').update(raw).digest('hex');
const isPrivate=(p,extension)=>p.endsWith('.private.'+extension);

function check(row) {
  if(!row||!namespaces.includes(row.namespace)||typeof row.key!=='string'||
      row.key.length===0||row.key.length>1024||row.key.includes('\0')||typeof row.payload!=='string')
    throw new Error('Namespace, record key or JSON payload invalid.');
  try { JSON.parse(row.payload); } catch { throw new Error('Snapshot payload is not valid JSON.'); }
  if(Buffer.byteLength(row.payload,'utf8')+Buffer.byteLength(row.key,'utf8')>acceptableBytes)
    throw new Error('Oversize D1 row: snapshot not imported. Use a reviewed large-record migration.');
  return {namespace:row.namespace,key:row.key,payload:row.payload};
}

export function inspectSnapshot(rows) {
  const clean=rows.map(check).sort(compare);
  if(clean.some((r,i)=>i>0&&compare(r,clean[i-1])===0))throw new Error('Duplicate namespace/key.');
  const counts=Object.fromEntries(namespaces.map(k=>[k,0]));
  const digest=createHash('sha256');
  for(const record of clean) {
    counts[record.namespace]++;
    digest.update(JSON.stringify(record)+'\n');
  }
  return {records:clean,counts,sha256:digest.digest('hex')};
}

export function toJsonLines(rows) {
  const s=inspectSnapshot(rows);
  return [JSON.stringify({format:'transbora-blobs-v1',counts:s.counts,sha256:s.sha256}),
    ...s.records.map(r=>JSON.stringify(r))].join('\n')+'\n';
}

export function fromJsonLines(text) {
  const [header,...lines]=text.trimEnd().split('\n').map(l=>JSON.parse(l));
  if(header?.format!=='transbora-blobs-v1'||!/^[a-f0-9]{64}$/.test(header.sha256))
    throw new Error('Snapshot header invalid.');
  const good=inspectSnapshot(lines);
  if(!timingSafeEqual(Buffer.from(header.sha256),Buffer.from(good.sha256))||
      namespaces.some(k=>header.counts?.[k]!==good.counts[k]))
    throw new Error('Snapshot integrity check failed.');
  return good;
}

/** Recover exact logical Blob contents including the original keys and JSON. */
export async function collectBlobs(openStore) {
  const rows=[];
  for(const namespace of namespaces) {
    const store=openStore(namespace);
    for await(const page of store.list({paginate:true})) {
      if(!page||!Array.isArray(page.blobs))throw new Error('Unreadable Blob listing.');
      for(const row of page.blobs) {
        const payload=await store.get(row.key,{type:'text'});
        if(typeof payload!=='string')throw new Error('Snapshot changed during export; retry after freezing writes.');
        rows.push({namespace,key:row.key,payload});
      }
    }
  }
  return inspectSnapshot(rows);
}

const sqlQuote=(s)=>"'"+s.replaceAll("'","''")+"'";
export function insertSql(snapshot) {
  // Plain INSERT deliberately refuses an overwrite. For live D1 use a NEW
  // empty database; confirm the counts and semantic round trip before routing.
  return snapshot.records.map(({namespace,key,payload})=>
    'INSERT INTO transbora_records(namespace,record_key,payload) VALUES ('+
    [namespace,key,payload].map(sqlQuote).join(',')+');').join('\n')+'\n';
}

async function writeNewPrivate(path,contents) {
  const handle=await open(path,'wx',0o600);
  try{await handle.writeFile(contents,'utf8');}finally{await handle.close();}
}

async function privateInput(path) {
  if(!isPrivate(path,'jsonl')||((await stat(path)).mode&0o077)!==0)
    throw new Error('Use an owner-only *.private.jsonl file (permissions 0600).');
  return fromJsonLines(await readFile(path,'utf8'));
}

async function main() {
  const [mode,input,output]=process.argv.slice(2);
  if(mode==='verify'&&input&&!output){const {counts,sha256}=await privateInput(input);
    console.log(JSON.stringify({counts,sha256}));return;}
  if(mode==='to-sql'&&input&&output&&isPrivate(output,'sql')) {
    const snapshot=await privateInput(input);
    await writeNewPrivate(output,insertSql(snapshot));
    return;
  }
  if(mode==='netlify-export'&&input&&!output&&isPrivate(input,'jsonl')) {
    const siteID=process.env.NETLIFY_SITE_ID;
    const token=process.env.NETLIFY_AUTH_TOKEN;
    if(!siteID||!token)throw new Error('Missing Netlify export environment variables.');
    const {getStore}=await import('@netlify/blobs');
    const data=await collectBlobs(name=>getStore({name,siteID,token,consistency:'strong',...(name==='transbora-organizer-private-v1'?{region:'eu-central-1'}:{})}));
    await writeNewPrivate(input,toJsonLines(data.records));
    console.log(JSON.stringify({counts:data.counts,sha256:data.sha256}));
    return;
  }
  throw new Error('Usage: netlify-export FILE.private.jsonl | verify FILE.private.jsonl | to-sql FILE.private.jsonl FILE.private.sql');
}

if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url) {
  main().catch(err=>{
    // Do not echo data, private keys, transport errors or credential details.
    console.error(err instanceof SyntaxError?'Invalid JSON snapshot.':
      /^Usage:|^Missing Netlify |^Use an owner-only |^Snapshot integrity |^Oversize D1/.test(err.message)
        ?err.message:'Snapshot operation failed. Existing files were not overwritten.');
    process.exitCode=1;
  });
}
