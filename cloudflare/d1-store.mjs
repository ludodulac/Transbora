/** Netlify Blobs shape backed by primary D1 reads and SQL upserts. */
export const NAMESPACES=Object.freeze([
  'transbora-event-records','transbora-private-links','transbora-choice-replies',
  'transbora-booking-states','transbora-organizer-private-v1'
]);
const utf8=new TextEncoder();
// Operational headroom under D1's 2,000,000-byte string/row limit.
const MAX_PAYLOAD_BYTES=1_900_000;
const boundedPayload=(value)=>{
  const raw=JSON.stringify(value);
  if(raw===undefined||utf8.encode(raw).byteLength>MAX_PAYLOAD_BYTES)
    throw Error('Unsupported or oversized D1 record');
  return raw;
};
const checkCount=(rows)=>{
  if(!Array.isArray(rows)||rows.length>100)throw Error('Bulk row limit exceeded');
};
const prefixEnd=prefix=>{
  if(typeof prefix!=='string'||!prefix.length||!/^[a-zA-Z0-9_/-]+$/.test(prefix))
    throw Error('Unsupported record key prefix');
  return prefix.slice(0,-1)+String.fromCharCode(prefix.charCodeAt(prefix.length-1)+1);
};

export function createStoreFactory(db){
  if(typeof db?.prepare!=='function')throw Error('D1 unavailable');
  // No read replica on the default binding: core requires strong token revocation.
  const q=(sql,...args)=>db.prepare(sql).bind(...args);
  return namespace=>{
    if(!NAMESPACES.includes(namespace))throw Error('Unknown Transbora namespace');
    const parseRows=(out)=>out.results.map(r=>({key:r.record_key,value:JSON.parse(r.payload)}));
    return {
      async get(key,{type='json'}={}){
        const r=await q('SELECT payload FROM transbora_records WHERE namespace=? AND record_key=?',
          namespace,key).first();
        return r==null?null:type==='json'?JSON.parse(r.payload):r.payload;
      },
      async setJSON(key,value,{onlyIfNew=false}={}){
        const tail=onlyIfNew?'DO NOTHING':'DO UPDATE SET payload=excluded.payload';
        const r=await q(`INSERT INTO transbora_records VALUES(?,?,?)
          ON CONFLICT(namespace,record_key) ${tail}`,namespace,key,boundedPayload(value)).run();
        return {modified:r.meta.changes>0};
      },
      async delete(key){
        await q('DELETE FROM transbora_records WHERE namespace=? AND record_key=?',namespace,key).run();
      },
      async list({prefix}){
        const result=await q(`SELECT record_key FROM transbora_records
            WHERE namespace=? AND record_key>=? AND record_key<?
            ORDER BY record_key LIMIT 1001`,namespace,prefix,prefixEnd(prefix)).all();
        return {blobs:result.results.map(x=>({key:x.record_key}))};
      },
      async listJSON(prefix){
        const result=await q(`SELECT record_key,payload FROM transbora_records
            WHERE namespace=? AND record_key>=? AND record_key<?
            ORDER BY record_key LIMIT 1001`,namespace,prefix,prefixEnd(prefix)).all();
        return parseRows(result).map(x=>x.value);
      },
      async getManyJSON(keys){
        checkCount(keys);
        if(!keys.length)return [];
        const result=await q(`SELECT record_key,payload FROM transbora_records
          WHERE namespace=? AND record_key IN (SELECT value FROM json_each(?))`,
          namespace,boundedPayload(keys)).all();
        const index=new Map(parseRows(result).map(r=>[r.key,r.value]));
        return keys.map(k=>index.has(k)?index.get(k):null);
      },
      async setManyJSON(rows,{onlyIfNew=false}={}){
        checkCount(rows);
        if(!rows.length)return {modified:0};
        // Convert every row to its canonical JSON before constructing the
        // bulk bind. Never silently skip an over-limit value or a collision.
        const raw=boundedPayload(rows.map(([k,v])=>[k,boundedPayload(v)]));
        const r=await q(`INSERT INTO transbora_records(namespace,record_key,payload)
          SELECT ?,json_extract(value,'$[0]'),json_extract(value,'$[1]') FROM json_each(?)
          WHERE 1 ${onlyIfNew?'':'ON CONFLICT(namespace,record_key) DO UPDATE SET payload=excluded.payload'}`,
          namespace,raw).run();
        return {modified:r.meta.changes};
      },
      async deleteMany(keys){
        checkCount(keys);
        if(keys.length)await q(`DELETE FROM transbora_records
          WHERE namespace=? AND record_key IN (SELECT value FROM json_each(?))`,
          namespace,boundedPayload(keys)).run();
      }
    };
  };
}

export async function reserveSncfBudget(db,limit,now=Date.now()){
  const raw=String(limit??'');
  if(!/^[1-9]\d{0,7}$/.test(raw)||Number(raw)<3)return false;
  // UTC is a local operations convention, not a purported SNCF reset policy.
  const day=new Date(now).toISOString().slice(0,10);
  const out=await db.prepare(`INSERT INTO transbora_provider_daily(day,used) VALUES(?,3)
    ON CONFLICT(day) DO UPDATE SET used=used+3 WHERE used+3<=?`).bind(day,Number(raw)).run();
  return out.meta.changes===1;
}
