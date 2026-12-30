import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
test('local administration reports an empty catalogue and remains private', {timeout:15000}, async()=>{
 const dir=mkdtempSync(join(tmpdir(),'wearable-admin-'));
 const child=spawn(process.execPath,['admin-server.mjs'],{env:{...process.env,ADMIN_PORT:'0',DRAFT_DB:join(dir,'test.sqlite')},stdio:['ignore','pipe','pipe']});
 try{
  const {base,token}=await new Promise((resolve,reject)=>{let output='';child.once('error',reject);child.once('exit',code=>reject(Error('Admin exited before ready: '+code)));child.stdout.on('data',data=>{output+=data;const m=output.match(/Private admin: (http:\/\/127\.0\.0\.1:\d+)\nSession token: ([a-f0-9]{64})/);if(m)resolve({base:m[1],token:m[2]});});});
  const get=(path,opts={})=>fetch(base+path,{...opts,headers:{Authorization:'Bearer '+token,'Content-Type':'application/json',...opts.headers}});
  assert.equal((await fetch(base+'/api/admin/catalog')).status,401);
  assert.equal((await get('/api/admin/catalog',{headers:{Origin:'https://invalid.example'}})).status,403);
  const html=await fetch(base+'/');assert.equal(html.status,200);assert.match(await html.text(),/Catalog control center/);assert.match(html.headers.get('x-robots-tag'),/noindex/);
  assert.equal((await fetch(base+'/admin.js')).status,200);
  const d=await (await get('/api/admin/catalog')).json();assert.equal(d.count,0);assert.deepEqual(d.rows,[]);assert.equal(d.publication_enabled,false);
  const w=await (await get('/api/admin/workspace')).json();assert.equal(w.total,0);assert.equal(w.checkout_enabled,false);
  assert.deepEqual(await (await get('/api/admin/editorial')).json(),[]);
  assert.deepEqual(await (await get('/api/admin/audit')).json(),[]);
 }finally{const exited=once(child,'exit');child.kill();await exited;rmSync(dir,{recursive:true,force:true});}
});
