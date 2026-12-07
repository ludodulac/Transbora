import {Buffer} from 'node:buffer';
import {scrypt as scryptCallback} from 'node:crypto';
import {promisify} from 'node:util';

const scrypt=promisify(scryptCallback);

/** Preserve Netlify's historical algorithm and its hex storage format. */
export async function deriveWorkspacePassword(password,salt){
  if(typeof password!=='string'||password.length<12||password.length>128||
    typeof salt!=='string'||!/^[a-f0-9]{48}$/.test(salt))
    throw Error('Invalid credentials envelope');
  const digest=await scrypt(password,Buffer.from(salt,'hex'),64,{N:16384,r:8,p:1,maxmem:64*1024*1024});
  return digest.toString('hex');
}
