import {readFileSync,statSync,lstatSync} from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';

const scopes={
 admin:{DATABASE_URL:['catalog_app','wearable_catalog'],MEDUSA_MONITOR_DATABASE_URL:['medusa_monitor','wearable_medusa'],PAYLOAD_MONITOR_DATABASE_URL:['payload_monitor','wearable_payload'],ADMIN_ACCESS_TOKEN:'hex'},
 medusa:{DATABASE_URL:['medusa_app','wearable_medusa'],JWT_SECRET:'secret',COOKIE_SECRET:'secret'},
 payload:{DATABASE_URL:['payload_app','wearable_payload'],PAYLOAD_SECRET:'secret'}
};
export function validateEnv(kind,raw){
 const expected=scopes[kind];if(!expected)throw Error('Unknown service');
 const values={};
 for(const line of raw.split(/\r?\n/)){
  if(!line.trim()||line.startsWith('#'))continue;
  const m=/^([A-Z_]+)=([^\r\n]+)$/.exec(line);
  if(!m||!Object.hasOwn(expected,m[1])||Object.hasOwn(values,m[1]))throw Error('Unexpected or duplicate environment field in '+kind);
  values[m[1]]=m[2];
 }
 for(const [key,rule] of Object.entries(expected)){
  const v=values[key];if(!v)throw Error('Missing '+kind+' '+key);
  if(Array.isArray(rule)){
   let u;try{u=new URL(v);}catch{throw Error('Invalid '+kind+' '+key);}
   if(!['postgres:','postgresql:'].includes(u.protocol)||!/^ep-[a-z0-9-]+(?:\.[a-z0-9-]+)+\.neon\.tech$/.test(u.hostname)||u.username!==rule[0]||u.pathname!=='/'+rule[1]||!u.password||u.port&&u.port!=='5432'||u.hash||u.searchParams.get('sslmode')!=='verify-full'||[...u.searchParams.keys()].some(k=>!['sslmode','channel_binding'].includes(k)))throw Error('Wrong scope or TLS configuration for '+kind+' '+key);
  }else if(rule==='hex'?!/^[a-f0-9]{64}$/.test(v):v.length<32||/placeholder|disposable|build-only/i.test(v))throw Error('Invalid secret strength for '+kind+' '+key);
 }
 if(kind==='medusa'&&values.JWT_SECRET===values.COOKIE_SECRET)throw Error('Medusa secrets must differ');
 return values;
}
export function readProtectedEnv(dir,kind){
 const file=path.join(dir,kind+'.env'),st=lstatSync(file);
 if(!st.isFile()||st.uid!==0||(st.mode&0o077)!==0)throw Error('Protected root-only environment file required for '+kind);
 return validateEnv(kind,readFileSync(file,'utf8'));
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{
  const dir=process.argv[2]||'/opt/wearable-staging/live/secrets',st=statSync(dir);
  if(!st.isDirectory()||st.uid!==0||(st.mode&0o077)!==0)throw Error('Protected secrets directory required');
  for(const kind of Object.keys(scopes))readProtectedEnv(dir,kind);
  console.log('PASS: all service scopes, TLS settings and protected environment files validated.');
 }catch(e){console.error('Preflight failed: '+e.message);process.exitCode=1;}
}
