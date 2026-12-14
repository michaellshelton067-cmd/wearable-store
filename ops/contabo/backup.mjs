import {spawn} from 'node:child_process';
import {mkdirSync,renameSync,unlinkSync,statSync} from 'node:fs';
import {pipeline} from 'node:stream/promises';
import path from 'node:path';
import {readProtectedEnv} from './preflight.mjs';
const [dir='/opt/wearable-staging/live/secrets',out='/opt/wearable-staging/backups']=process.argv.slice(2);
const recipient=process.env.AGE_RECIPIENT;
if(!recipient||!/^age1[0-9a-z]{58}$/.test(recipient))throw Error('Configure an external age public recipient; keep the corresponding private key off-server');
if(process.getuid?.()!==0)throw Error('Root-only backup operation');
process.umask(0o077);mkdirSync(out,{recursive:true,mode:0o700});
const st=statSync(out);if(st.uid!==0||(st.mode&0o077)!==0)throw Error('Protected backup directory required');
function done(child,label){return new Promise((resolve,reject)=>{child.once('error',()=>reject(Error(label+' could not start')));child.once('close',c=>c===0?resolve():reject(Error(label+' failed')));});}
for(const kind of ['admin','medusa','payload']){
 const u=new URL(readProtectedEnv(dir,kind).DATABASE_URL);
 const db=u.pathname.slice(1),stamp=new Date().toISOString().replace(/[:.]/g,'-'),dest=path.join(out,db+'-'+stamp+'.dump.age'),tmp=dest+'.partial';
 const env={PATH:process.env.PATH,PGHOST:u.hostname,PGPORT:u.port||'5432',PGDATABASE:db,PGUSER:decodeURIComponent(u.username),PGPASSWORD:decodeURIComponent(u.password),PGSSLMODE:'verify-full',PGSSLROOTCERT:'/etc/ssl/certs/ca-certificates.crt',PGCONNECT_TIMEOUT:'15'};
 // Container receives only scoped PostgreSQL credentials through its runtime environment.
 // No secrets in command arguments or output, and plaintext dumps never touch disk.
 const pg=spawn('docker',['run','--rm','-i',...Object.keys(env).filter(k=>k.startsWith('PG')).flatMap(k=>['-e',k]),'postgres:18','pg_dump','--format=custom','--no-owner','--no-privileges'],{env,stdio:['ignore','pipe','ignore']});
 const enc=spawn('age',['-r',recipient,'-o',tmp],{stdio:['pipe','ignore','ignore']});
 try{await Promise.all([pipeline(pg.stdout,enc.stdin),done(pg,'pg_dump'),done(enc,'age')]);renameSync(tmp,dest);console.log('Encrypted backup created: '+db);}
 catch(e){pg.kill();enc.kill();try{unlinkSync(tmp);}catch{}throw Error('Backup failed for '+db);}
}
