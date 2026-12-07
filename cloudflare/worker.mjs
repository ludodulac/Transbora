import {Buffer} from 'node:buffer';
import {createChoiceHandler} from '../backend/choice-core.mjs';
import {createWorkspaceHandler} from '../backend/workspace-core.mjs';
import {createSncfHandler} from '../backend/sncf-core.mjs';
import {createStoreFactory,reserveSncfBudget} from './d1-store.mjs';

const API=new Map([
  ['/api/transbora','choices'],['/.netlify/functions/transbora-api','choices'],
  ['/api/transbora-workspace','workspace'],['/.netlify/functions/transbora-workspace','workspace'],
  ['/api/sncf/journeys','sncf'],['/.netlify/functions/sncf-journeys','sncf']
]);
const privatePages=new Set(['/choix.html','/suivi.html','/organisation.html','/transfert.html']);
const HEADERS={'cache-control':'no-store, private','referrer-policy':'no-referrer',
  'x-robots-tag':'noindex, nofollow','x-content-type-options':'nosniff'};
const failure=(error,status,extra={},headers={})=>Response.json({error,...extra},
  {status,headers:{...HEADERS,...headers}});
const keyNames={choices:'RATE_CHOICES',workspace:'RATE_WORKSPACE',sncf:'RATE_SNCF'};
const bodyLimits={choices:175000,workspace:35000,sncf:1500};

function masterSecret(env,key){return typeof env[key]==='string'?env[key]:'';}
function readRailSecret(env){
  const legacy=masterSecret(env,'TRANSBORA_SNCF_ACCESS_B64');
  if(legacy){
    const token=Buffer.from(legacy,'base64').toString('utf8').trim();
    if(/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(token))return token;
  }
  return masterSecret(env,'SNCF_API_TOKEN');
}
const railReady=env=>/^[1-9]\d{0,7}$/.test(String(env.TRANSBORA_SNCF_DAILY_REQUEST_LIMIT??''))&&
  Number(env.TRANSBORA_SNCF_DAILY_REQUEST_LIMIT)>=3;
const cachePerBinding=new WeakMap();

function rail(env,fetcher,clock){
  const token=readRailSecret(env);
  const old=env.DB&&cachePerBinding.get(env.DB);
  if(old&&old.token===token&&old.fetcher===fetcher&&old.clock===clock&&
    old.limit===env.TRANSBORA_SNCF_DAILY_REQUEST_LIMIT)return old.handle;
  const handle=createSncfHandler({readToken:()=>token,fetcher,
    ready:()=>railReady(env),
    beforeLookup:()=>railReady(env)&&reserveSncfBudget(env.DB,env.TRANSBORA_SNCF_DAILY_REQUEST_LIMIT,clock())});
  if(env.DB)cachePerBinding.set(env.DB,{token,handle,fetcher,clock,limit:env.TRANSBORA_SNCF_DAILY_REQUEST_LIMIT});
  return handle;
}

function internalKdf(env){
  return async(password,salt)=>{
    // Sixteen bounded shards; no password or digest is persisted or logged.
    const stub=env.PASSWORD_KDF.getByName('workspace-kdf-'+salt[0]);
    const digest=await stub.derive(password,salt);
    if(typeof digest!=='string'||!/^[a-f0-9]{128}$/.test(digest))
      throw Error('Password verifier unavailable');
    return digest;
  };
}

async function boundedRequest(req,limit){
  if(Number(req.headers.get('content-length'))>limit)return null;
  if(!req.body)return req;
  const reader=req.body.getReader(), chunks=[];
  let size=0;
  try{
    while(true){
      const {done,value}=await reader.read();
      if(done)break;
      size+=value.byteLength;
      if(size>limit){
        // Do not continue waiting on a client sending an oversized stream.
        reader.cancel().catch(()=>{});
        return null;
      }
      chunks.push(value);
    }
  }finally{reader.releaseLock();}
  const body=new Uint8Array(size);
  let cursor=0;
  for(const c of chunks){body.set(c,cursor);cursor+=c.byteLength;}
  return new Request(req.url,{method:req.method,headers:req.headers,body});
}

const trustedOrigin=(url,env)=>typeof env.TRANSBORA_CANONICAL_ORIGIN==='string'&&
  env.TRANSBORA_CANONICAL_ORIGIN===url.origin;
function hardened(response){
  const headers=new Headers(response.headers);
  for(const [name,value] of Object.entries(HEADERS))headers.set(name,value);
  return new Response(response.body,{status:response.status,statusText:response.statusText,headers});
}

export function createWorker({fetcher,clock=()=>Date.now()}={}){
 return {
  async fetch(request,env){
    const url=new URL(request.url),kind=API.get(url.pathname);
    if(!kind){
      if(url.pathname.startsWith('/api/')||url.pathname.startsWith('/.netlify/functions/'))
        return failure('Service inconnu.',404);
      if(!env.ASSETS?.fetch)return failure('Page introuvable.',404);
      // Explicit root mapping retains old / links without globally enabling
      // HTML redirects that could change the legacy /choix.html addresses.
      const assetRequest=url.pathname==='/'?new Request(new URL('/index.html',url),request):request;
      const response=await env.ASSETS.fetch(assetRequest);
      return privatePages.has(url.pathname)?hardened(response):response;
    }
    try{
      // The private office on a secondary host is denied even when both
      // hosts can reach the same Worker/D1. Set the isolated preview origin
      // separately and never attach preview and production to the same DB.
      if(kind==='workspace'&&!trustedOrigin(url,env))
        return failure('Disponible uniquement sur le site principal.',403);
      if(request.method==='POST'){
        const limiter=env[keyNames[kind]];
        if(typeof limiter?.limit!=='function')return failure('Service temporairement indisponible.',503);
        const key=request.headers.get('CF-Connecting-IP')||'no-ip';
        const {success}=await limiter.limit({key});
        if(!success)return failure('Trop de requêtes. Réessayez dans une minute.',429,{}, {'retry-after':'60'});
        request=await boundedRequest(request,bodyLimits[kind]);
        if(!request)return failure('Requête trop volumineuse.',413);
      }
      if(kind==='sncf')return hardened(await rail(env,fetcher,clock)(request));
      const getStore=createStoreFactory(env.DB);
      const hasKdf=typeof env.PASSWORD_KDF?.getByName==='function';
      const workspace=()=>createWorkspaceHandler({
        getStore,clock,masterKey:()=>masterSecret(env,'TRANSBORA_WORKSPACE_SETUP_KEY'),
        derivePassword:hasKdf?internalKdf(env):undefined
      });
      if(kind==='choices')return hardened(await createChoiceHandler({
        getStore,clock,masterKey:()=>masterSecret(env,'TRANSBORA_MASTER_KEY'),
        openDemo:()=>trustedOrigin(url,env)&&env.TRANSBORA_OPEN_DEMO==='1',
        canCreate:async req=>{
          if(!trustedOrigin(url,env)||req.headers.get('origin')!==url.origin||!req.headers.get('cookie'))
            return false;
          const sessionRequest=new Request(new URL('/api/transbora-workspace',url),{
            method:'POST',headers:{origin:url.origin,'content-type':'application/json',cookie:req.headers.get('cookie')},
            body:JSON.stringify({action:'me'}),
          });
          const session=await workspace()(sessionRequest);
          if(!session.ok)return false;
          return ['manager','editor'].includes((await session.json()).role);
        },
      })(request));
      if(!hasKdf&&env.TRANSBORA_REQUIRE_DURABLE_KDF==='1')
        return failure('Service temporairement indisponible.',503);
      return hardened(await workspace()(request));
    }catch{
      // Internal storage/configuration failures never echo traveler names,
      // link tokens, keys or provider details.
      return failure('Service temporairement indisponible.',503);
    }
  }
 };
}
export default createWorker();
