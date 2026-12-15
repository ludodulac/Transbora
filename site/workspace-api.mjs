/** The live organizer workspace only; the fictional rehearsal has its own API. */
export async function workspaceApi(action,payload={}){
 let response;
 try{
  response=await fetch('/api/transbora-workspace',{
   method:'POST',credentials:'same-origin',cache:'no-store',
   headers:{'content-type':'application/json'},body:JSON.stringify({action,...payload})
  });
 }catch{throw Error('Le service sécurisé est momentanément indisponible.');}
 let result={};try{result=await response.json()}catch{}
 if(!response.ok)throw Object.assign(Error(result.error||'Action refusée ('+response.status+').'),{status:response.status});
 return result;
}
