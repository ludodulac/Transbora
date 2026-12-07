/** Print a cutover-only redirect fragment; never writes to or contacts Netlify. */
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';

export function redirectsFor(input){
  const u=new URL(input);
  if(u.protocol!=='https:'||u.port||u.username||u.password||u.pathname!=='/'||u.search||u.hash||
      !/^(?:[a-z0-9][a-z0-9-]*\.)+[a-z0-9][a-z0-9-]*$/i.test(u.hostname)||
      u.hostname==='localhost'||u.hostname.endsWith('.netlify.app')||u.hostname.endsWith('.invalid'))
    throw new Error('Provide the approved new HTTPS origin, without paths or credentials.');
  // A Location without its own fragment preserves the browser's original
  // fragment (RFC 9110 §10.2.2); do not divert any API write.
  return ['/choix.html','/suivi.html','/organisation.html']
    .map(p=>p+' '+u.origin+p+' 302!').join('\n')+'\n';
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
  try{process.stdout.write(redirectsFor(process.argv[2]));}
  catch{console.error('Expected an approved HTTPS origin. Nothing was changed.');process.exitCode=1;}
}
