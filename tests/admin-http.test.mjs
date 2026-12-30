import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
test('local administration enforces authentication, origin, revision and draft-only publication', {timeout:15000}, async()=>{
 const dir=mkdtempSync(join(tmpdir(),'wearable-admin-'));
 const reader='b'.repeat(64);
 const child=spawn(process.execPath,['admin-server.mjs'],{env:{...process.env,ADMIN_PORT:'0',ADMIN_READER_TOKEN:reader,DRAFT_CATALOG_READ_ENABLED:'true',DRAFT_DB:join(dir,'test.sqlite')},stdio:['ignore','pipe','pipe']});
 try{
  const {base,token}=await new Promise((resolve,reject)=>{let output='';child.once('error',reject);child.once('exit',code=>reject(Error('Admin exited before ready: '+code)));child.stdout.on('data',data=>{output+=data;const m=output.match(/Private admin: (http:\/\/127\.0\.0\.1:\d+)\nSession token: ([a-f0-9]{64})/);if(m)resolve({base:m[1],token:m[2]});});});
  const login=await fetch(base+'/admin/login');assert.equal(login.status,200);assert.doesNotMatch(await login.text(),/admin-screens/);
  const session=await fetch(base+'/api/admin/session',{method:'POST',headers:{Authorization:'Bearer '+token,Origin:base}});
  assert.equal(session.status,200);
  const cookie=session.headers.get('set-cookie').split(';')[0];
  const get=(path,opts={})=>fetch(base+path,{...opts,headers:{Authorization:'Bearer '+token,Cookie:cookie,'Content-Type':'application/json',...opts.headers}});
  const adminPages=['/admin','/admin/products','/admin/products/new','/admin/products/prod_1/edit',
   '/admin/products/prod_1/duplicate','/admin/seo','/admin/seo/readiness','/admin/media','/admin/editorial',
   '/admin/variants','/admin/variants/edit?sku=OR5-GOLD-6','/admin/orders','/admin/inventory','/admin/margins',
   '/admin/history','/admin/payments','/admin/payments/transactions','/admin/payments/ledger',
   '/admin/settings/payments/stripe','/admin/settings/payments/paypal','/admin/customers'];
  for(const path of adminPages){
   if(path!=='/admin'){
    const denied=await fetch(base+path,{redirect:'manual'});
    assert.equal(denied.status,302,path);
    assert.equal(denied.headers.get('location'),'/admin/login',path);
   }
   const res=await get(path);
   assert.equal(res.status,200,path);
   assert.match(res.headers.get('content-type'),/text\/html/);
   assert.match(res.headers.get('cache-control'),/no-store/);
   assert.match(res.headers.get('x-robots-tag'),/noindex/);
   assert.ok(!(await res.text()).includes(token));
  }
  for(const path of ['/admin/extra','/admin/products/invalid!/edit','/admin/orders/unknown','/admin/settings/payments/live']){
   assert.equal((await fetch(base+path)).status,401,path);
   assert.equal((await get(path)).status,404,path);
  }
  assert.equal((await fetch(base+'/routes.mjs',{redirect:'manual'})).status,302);
  assert.match((await get('/routes.mjs')).headers.get('content-type'),/javascript/);
  assert.equal((await fetch(base+'/api/admin/customers')).status,401);
  assert.equal((await get('/api/admin/customers',{headers:{Authorization:'Bearer '+reader}})).status,403);
  assert.equal((await get('/api/admin/customers')).status,503);
  assert.equal((await get('/admin/customers/new')).status,200);
  assert.equal((await get('/admin/customers/segments')).status,404);
  assert.equal((await fetch(base+'/api/admin/payments')).status,401);
  assert.equal((await fetch(base+'/api/admin/payments/transactions')).status,401);
  assert.equal(await (await get('/api/admin/payments/transactions',{headers:{Authorization:'Bearer '+reader}})).json(),null);
  assert.equal((await get('/api/admin/payments',{method:'POST',headers:{Authorization:'Bearer '+reader},body:'{}'})).status,403);
  assert.equal((await get('/api/admin/payments',{method:'POST',body:'{}'})).status,503);
  assert.equal((await (await get('/api/admin/payments')).json()).enabled,false);
  const dashboard=await (await get('/')).text();
  assert.ok(dashboard.includes('https://dashboard.stripe.com/test/dashboard'));
  assert.ok(dashboard.includes('https://developer.paypal.com/dashboard/applications/sandbox'));
  assert.equal((await fetch(base+'/api/admin/catalog')).status,401);
  assert.equal((await fetch(base+'/api/admin/inventory')).status,401);
  assert.equal((await get('/api/admin/inventory')).status,503);
  assert.equal((await fetch(base+'/api/internal/catalog')).status,401);
  const projection=await (await get('/api/internal/catalog')).json();assert.equal(projection.variants.length,48);assert.equal(projection.checkout_available,false);assert.ok(projection.variants.every(v=>!Object.hasOwn(v,'source_note')&&!Object.hasOwn(v,'supplier_cost_cents')));
  assert.equal((await get('/api/admin/catalog',{headers:{Origin:'https://invalid.example'}})).status,403);
  const html=await get('/');assert.equal(html.status,200);assert.match(await html.text(),/Catalog control center/);assert.match(html.headers.get('x-robots-tag'),/noindex/);
  assert.equal((await fetch(base+'/admin.js',{redirect:'manual'})).status,302);
  assert.equal((await get('/admin.js')).status,200);
  const d=await (await get('/api/admin/catalog')).json();assert.equal(d.count,48);assert.equal(d.publication_enabled,false);
  const sku=d.rows[0].sku,path='/api/admin/variants/'+sku;
  assert.equal((await get(path,{method:'PATCH',body:JSON.stringify({revision:0,stock_quantity:1,source_note:'Synthetic test'})})).status,200);
  assert.equal((await get(path,{method:'PATCH',body:JSON.stringify({revision:0,stock_quantity:2,source_note:'Synthetic test'})})).status,409);
  const w=await (await get('/api/admin/workspace')).json();assert.equal(w.checkout_enabled,false);assert.equal(w.counts.stock,1);
  assert.equal((await get('/api/admin/editorial')).status,200);
  const access={Authorization:'Bearer '+reader};
  assert.deepEqual(await (await get('/api/admin/session',{headers:access})).json(),{role:'reader'});
  assert.deepEqual(await (await get('/api/admin/session')).json(),{role:'editor'});
  assert.equal((await get('/api/admin/catalog',{headers:access})).status,200);
  for(const target of [path,'/api/admin/editorial/gold','/api/admin/media/gold']){
   const res=await get(target,{headers:access,method:'PATCH',body:'{}'});
   assert.equal(res.status,403);
  }
  const media='/api/admin/media/gold';
  const patch={revision:0,view:'overhead',alt:'Top view of gold ring',caption:'Gold'};
  const save=body=>get(media,{method:'PATCH',body:JSON.stringify(body)});
  assert.equal((await fetch(base+media)).status,401);
  assert.equal((await fetch(base+media,{method:'PATCH',body:JSON.stringify(patch)})).status,401);
  for(const change of [{alt:' '},{caption:'x'.repeat(241)},{view:'https://example.org'},{url:'x'}])
   assert.equal((await save({...patch,...change})).status,400);
  assert.equal((await save(patch)).status,200);
  assert.equal((await save(patch)).status,409);
  const pages=async()=> (await (await get('/api/internal/editorial')).json()).pages;
  assert.deepEqual((await pages()).find(p=>p.id==='gold').artwork,{...patch,revision:1});
  const history=await (await get(media)).json();
  const {alt,caption,view}=history.versions[1];
  assert.equal((await save({alt,caption,view,revision:1})).status,200);
  assert.deepEqual((await (await get(media)).json()).versions.map(r=>r.revision),[2,1,0]);
  assert.equal((await pages()).find(p=>p.id==='gold').artwork.view,'angled');
  assert.equal((await pages()).find(p=>p.id==='black').artwork,null);
  const editorial='/api/admin/editorial/gold';
  const update={method:'PATCH',body:JSON.stringify({revision:0,title:'Fixture',description:'',review_note:'Sensitive note'})};
  assert.equal((await get(editorial,update)).status,200);
  assert.equal((await get(editorial,update)).status,409);
  const log=await (await get('/api/admin/audit',{headers:access})).json();
  assert.equal(log.filter(e=>e.kind==='media').length,2);
  assert.equal(log.filter(e=>e.kind==='editorial').length,1);
  assert.deepEqual(JSON.parse(log.find(e=>e.kind==='editorial').changed_fields),['title','review_note']);
  assert.ok(!JSON.stringify(log).includes('Sensitive note'));
 }finally{const exited=once(child,'exit');child.kill();await exited;rmSync(dir,{recursive:true,force:true});}
});

test('local admin:open selects a fresh port while an older instance is listening', {timeout:15000}, async()=>{
 const dir=mkdtempSync(join(tmpdir(),'roger admin '));
 const children=[];
 async function start(port,args){
  const child=spawn(process.execPath,['admin-server.mjs',...args],{
   env:{...process.env,CI:'true',ADMIN_MODE:'local',ADMIN_PORT:port,DRAFT_STORAGE:'sqlite',
    DRAFT_DB:join(dir,'drafts.sqlite')},stdio:['ignore','pipe','ignore']
  });
  children.push(child);
  return new Promise((resolve,reject)=>{
   let output='';
   child.once('error',reject);
   child.once('exit',()=>reject(Error('Local admin stopped before startup')));
   child.stdout.on('data',chunk=>{
    output+=chunk;
    const login=output.match(/Private admin: (http:\/\/127\.0\.0\.1:\d+)\s+Session token: ([a-f0-9]{64})/);
    const link=output.match(/Open rogercms: (\S+)\s/);
    if(login&&(!args.length||link))resolve({origin:login[1],token:login[2],link:link?.[1]});
   });
  });
 }
 try{
  const old=await start('0',[]);
  const fresh=await start(new URL(old.origin).port,['--open']);
  assert.notEqual(old.origin,fresh.origin);
  assert.equal(fresh.link,fresh.origin+'/admin/products');
  const login=await fetch(fresh.origin+'/admin/login');assert.equal(login.status,200);
  const auth=await fetch(fresh.origin+'/api/admin/session',{method:'POST',headers:{Authorization:'Bearer '+fresh.token,Origin:fresh.origin}});
  assert.equal(auth.status,200);
  const cookie=auth.headers.get('set-cookie').split(';')[0];
  const res=await fetch(fresh.link,{headers:{Cookie:cookie}});
  assert.equal(res.status,200);
  assert.match(await res.text(),/<template id="admin-screens">/);
  const session=(origin,token)=>fetch(origin+'/api/admin/session',{headers:{Authorization:'Bearer '+token}});
  assert.equal((await session(fresh.origin,old.token)).status,401);
  assert.equal((await session(fresh.origin,fresh.token)).status,200);
  assert.equal((await session(old.origin,old.token)).status,200);
 }finally{
  await Promise.all(children.map(async child=>{
   if(child.exitCode!==null||child.signalCode!==null)return;
   const exited=once(child,'exit');
   child.kill();await exited;
  }));
  rmSync(dir,{recursive:true,force:true});
 }
});
