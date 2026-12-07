/** Loopback-only workerd + D1 preview. No Cloudflare, Netlify, or rail credentials. */
import {readFile,readdir,stat} from 'node:fs/promises';
import {dirname,join,resolve} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {Miniflare} from 'miniflare';

const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
export const demoSetupKey='local-setup-fictional-2026';
export const demoMasterKey='local-choice-fictional-2026';
const assetsMaxBytes=25*1024*1024;

export async function assertAssetBudget(directory){
  for(const entry of await readdir(directory,{withFileTypes:true})){
    const path=join(directory,entry.name);
    if(entry.isSymbolicLink())throw new Error('Public asset symlink refused: '+entry.name);
    if(entry.isDirectory())await assertAssetBudget(path);
    else if((await stat(path)).size>assetsMaxBytes)throw new Error('Cloudflare Assets >25 MiB: '+entry.name);
  }
}

export async function preview({port=8787,openDemo=true}={}){
  if(!Number.isInteger(port)||port<1024||port>65535)throw new Error('Invalid loopback preview port');
  const origin='http://127.0.0.1:'+port,site=join(root,'site');
  await assertAssetBudget(site);
  const local=new Miniflare({
    host:'127.0.0.1',port,
    compatibilityDate:'2026-08-06',compatibilityFlags:['nodejs_compat'],
    modules:true,scriptPath:join(root,'cloudflare','edge.mjs'),modulesRoot:root,
    modulesRules:[{type:'ESModule',include:['**/*.mjs']}],
    assets:{directory:site,binding:'ASSETS',routerConfig:{invoke_user_worker_ahead_of_assets:true,has_user_worker:true},
      assetConfig:{html_handling:'none',not_found_handling:'none'}},
    d1Databases:{DB:'transbora-fixtures-in-memory'},
    durableObjects:{PASSWORD_KDF:{className:'PasswordKdf',useSQLite:true}},
    ratelimits:{
      RATE_CHOICES:{namespace_id:'2101',simple:{limit:80,period:60}},
      RATE_WORKSPACE:{namespace_id:'2102',simple:{limit:60,period:60}},
      RATE_SNCF:{namespace_id:'2103',simple:{limit:35,period:60}},
    },
    bindings:{
      TRANSBORA_CANONICAL_ORIGIN:origin,TRANSBORA_OPEN_DEMO:openDemo?'1':'0',TRANSBORA_REQUIRE_DURABLE_KDF:'1',
      TRANSBORA_MASTER_KEY:demoMasterKey,TRANSBORA_WORKSPACE_SETUP_KEY:demoSetupKey,
    },
  });
  try{
    await local.ready;
    const db=await local.getD1Database('DB');
    const folder=join(root,'cloudflare','migrations');
    for(const name of (await readdir(folder)).filter(f=>f.endsWith('.sql')).sort()){
      const source=(await readFile(join(folder,name),'utf8')).replace(/^\s*--.*$/gm,'');
      for(const sql of source.split(';').map(x=>x.trim()).filter(Boolean))
        await db.prepare(sql).run();
    }
    return {local,db,origin};
  }catch(err){
    await local.dispose();throw err;
  }
}

if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
  const {local,origin}=await preview({port:Number(process.env.TRANSBORA_LOCAL_PORT||8787)});
  console.log('Transbora local (données jetables) : '+origin+'/organisation.html?demo=1');
  console.log('Recherche / propositions : '+origin+'/events.html');
  for(const sig of ['SIGINT','SIGTERM'])process.on(sig,async()=>{await local.dispose();process.exit(0);});
}
