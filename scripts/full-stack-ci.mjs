import {verifyCustomerAccounts} from './verify-customer-accounts.mjs';
import {createHash,randomBytes} from 'node:crypto';
import {verifyBrand} from './verify-brand.mjs';
import {spawn,execFileSync} from 'node:child_process';
import {readFileSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import assert from 'node:assert/strict';
if(process.env.CI!=='true'||process.env.STACK_CI_TEST!=='true'||process.env.RAILWAY_ENVIRONMENT_ID)throw Error('Disposable CI only');
const readerToken='b'.repeat(64),adminToken='a'.repeat(64),medusaToken='disposable-ci-stack-read-token-000000000';
const pgPort=Number(process.env.STACK_CI_PG_PORT??5432);
const redisPort=Number(process.env.STACK_CI_REDIS_PORT??6379);
for(const port of [pgPort,redisPort])assert.ok(Number.isInteger(port)&&port>0&&port<=65535);
const db=name=>'postgresql://ci:disposable_ci_only@127.0.0.1:'+pgPort+'/'+name;
const readerKey=readFileSync(join(tmpdir(),'wearable-ci-payload-key'),'utf8');
const base={...process.env,NODE_ENV:'production',NEXT_TELEMETRY_DISABLED:'1'};
const children=[];
function start(dir,args,env){
 const c=spawn(process.execPath,args,{cwd:dir,env:{...base,...env},stdio:'inherit'});children.push(c);return c;
}
const admin='http://draft-admin.railway.internal:8080',medusa='http://medusa.railway.internal:9000',cms='http://payload.railway.internal:3001',store='http://127.0.0.1:3180';
async function ready(url,child){for(let i=0;i<(process.platform==='win32'?600:90);i++){if(child.exitCode!==null)throw Error('Provider exited: '+url);try{const r=await fetch(url,{signal:AbortSignal.timeout(2000)});await r.text();if(r.ok)return;}catch{}await delay(1000);}throw Error('Service not ready: '+url);}
const auth={Authorization:'Bearer '+adminToken,'Content-Type':'application/json'};
async function json(url,opts={}){const r=await fetch(url,{...opts,signal:AbortSignal.timeout(12000)});assert.equal(r.status,200,url+' returned '+r.status);return r.json();}
try{
 const medusaEnv={DATABASE_URL:db('wearable_medusa'),REDIS_URL:'redis://127.0.0.1:'+redisPort,JWT_SECRET:'disposable-build-only-jwt-0000000000',COOKIE_SECRET:'disposable-build-only-cookie-00000000',STORE_CORS:store,ADMIN_CORS:admin,AUTH_CORS:admin,MEDUSA_INTERNAL_READ_TOKEN:medusaToken,PORT:'9000'};
 const m=start('providers/medusa/.medusa/server',['../../node_modules/@medusajs/cli/cli.js','start','--host','127.0.0.1'],medusaEnv);
 const c=start('providers/payload',['node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','3001'],{DATABASE_URL:db('wearable_payload'),PAYLOAD_SECRET:'disposable-payload-ci-only-secret-000000'});
 await Promise.all([ready(medusa+'/health',m),ready(cms+'/api/healthz',c)]);
 const a=start('.',['admin-server.mjs'],{ADMIN_MODE:'railway-private',PORT:'8080',RAILWAY_PRIVATE_DOMAIN:'draft-admin.railway.internal',ADMIN_ACCESS_TOKEN:adminToken,ADMIN_READER_TOKEN:readerToken,DRAFT_STORAGE:'postgres',DATABASE_URL:db('wearable_catalog'),DRAFT_CATALOG_READ_ENABLED:'true',MEDUSA_INTERNAL_URL:medusa,MEDUSA_INTERNAL_READ_TOKEN:medusaToken,PAYLOAD_INTERNAL_URL:cms,PAYLOAD_READER_KEY:readerKey});
 await ready(admin+'/healthz',a);
 const sf=start('storefront',['node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','3180'],{PAYLOAD_INTERNAL_URL:cms,PAYLOAD_READER_KEY:readerKey,DRAFT_CATALOG_URL:admin+'/api/internal/catalog',PORT:'3180',RAILWAY_PRIVATE_DOMAIN:'storefront.railway.internal'});
 await ready(store+'/api/healthz',sf);
 console.log('Connected storefront health verified');
 execFileSync(process.execPath,['scripts/migrate-customer-auth.mjs'],{env:{...process.env,CUSTOMER_DATABASE_URL:db('wearable_catalog')},stdio:'inherit'});
 const {default:pgAuth}=await import('pg');
 const {customerSessionRepository}=await import('../src/customer-session-repository.mjs');
 const {newCustomerSession,authenticateCustomerSession}=await import('../src/customer-session.mjs');
 const {customerLoginLimiter}=await import('../src/customer-login-limiter.mjs');
 const authPool=new pgAuth.Pool({connectionString:db('wearable_catalog')});
 try{
 const sessions=customerSessionRepository(authPool),{token,record}=newCustomerSession({customerId:'ci-auth-fixture'});
 await sessions.saveSession(record);
 assert.equal((await authenticateCustomerSession({token},sessions)).customerId,'ci-auth-fixture');
 await sessions.revokeSession(record.tokenHash);
 await assert.rejects(()=>authenticateCustomerSession({token},sessions));
 const limiter=customerLoginLimiter(authPool);
 const loginFixture= randomBytes(16).toString('hex')+'@example.invalid';
 const attempts=await Promise.all(Array.from({length:8},()=>limiter.allow(loginFixture)));
 assert.equal(attempts.filter(Boolean).length,5);
 }finally{await authPool.end();}
 assert.equal((await fetch(store+'/api/account/login',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'})).status,503);
 console.log('Persistent sessions, revocation, concurrent rate limits and disabled login verified');
 const w=await json(admin+'/api/admin/workspace',{headers:auth});
 assert.ok(w.integrations.some(x=>x.name==='Medusa'&&x.runtime_verified&&x.matched_variants===48&&x.reconciled));
 assert.ok(w.integrations.some(x=>x.name==='Payload CMS'&&x.runtime_verified&&x.editorial_records===2));
 assert.equal((await fetch(admin+'/api/admin/workspace')).status,401);
 assert.equal((await fetch(medusa+'/internal/catalog')).status,401);
 assert.equal((await fetch(medusa+'/internal/inventory')).status,401);
 assert.equal((await fetch(admin+'/api/admin/inventory')).status,401);
 const inventory=await json(admin+'/api/admin/inventory',{headers:auth});
 assert.equal(inventory.rows.length,48);
 assert.ok(inventory.rows.every(row=>row.status==='unverified'&&row.locations===1&&row.stocked===0&&row.reserved===0&&row.available===0));
 assert.equal(inventory.reconciled,false);
 for(const token of ['invalid-ci-token','a'.repeat(63),'a'.repeat(65)]){
  assert.equal((await fetch(admin+'/api/admin/workspace',{headers:{Authorization:'Bearer '+token},signal:AbortSignal.timeout(12000)})).status,401);
 }
 assert.equal((await fetch(medusa+'/internal/catalog',{headers:{Authorization:'Bearer invalid-ci-token'},signal:AbortSignal.timeout(12000)})).status,401);
 const readHeaders={Authorization:'Bearer '+readerToken};
 assert.equal((await json(admin+'/api/admin/session',{headers:readHeaders})).role,'reader');
 assert.equal((await fetch(admin+'/api/admin/editorial/gold',{method:'PATCH',headers:readHeaders,body:'{}'})).status,403);
 const deniedEdit=await fetch(admin+'/api/admin/editorial/gold',{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({title:'Unauthorized fixture'}),signal:AbortSignal.timeout(12000)});
 assert.equal(deniedEdit.status,401);
 await verifyBrand(cms,store);
 const anonymous=await fetch(cms+'/api/seo-pages');assert.ok([401,403].includes(anonymous.status));
 await json(admin+'/api/admin/media/gold',{method:'PATCH',headers:auth,body:JSON.stringify({revision:0,view:'overhead',alt:'Gold overhead fixture',caption:'Fixture caption'})});
 const pages=await json(admin+'/api/admin/editorial',{headers:auth});
 const gold=pages.find(p=>p.page_id==='gold');assert.ok(gold);
 await json(admin+'/api/admin/editorial/gold',{method:'PATCH',headers:auth,body:JSON.stringify({revision:gold.revision,title:'Integration fixture title',description:'Integration fixture description',keyword:'',review_note:'Integration fixture review'})});
 const plan=await json(admin+'/api/admin/editorial/sync-preview',{headers:auth});
 assert.equal(plan.unchanged.length,1);assert.equal(plan.creates.length,0);assert.equal(plan.blocked.length,5);
 const rendered=await fetch(store+'/oura-ring-5/gold');assert.equal(rendered.status,200);assert.match(rendered.headers.get('x-robots-tag')||'',/noindex/);const html=await rendered.text();assert.ok(html.includes('Integration fixture title'));assert.ok(!html.includes('Integration fixture review'));
 assert.ok(html.includes('aria-label="Gold overhead fixture"'));assert.ok(html.includes('<figcaption>Fixture caption</figcaption>'));
 const silver=await fetch(store+'/oura-ring-5/silver');
 assert.equal(silver.status,200);
 const silverHtml=await silver.text();
 assert.ok(silverHtml.includes('Reviewed silver fixture')&&silverHtml.includes('Content from Payload alone'));
 assert.ok(silverHtml.includes('REVIEWED CMS CONTENT'));
 assert.ok(!silverHtml.includes('Private silver review')&&!silverHtml.includes('Secret fixture keyword'));
 const variants=await json(admin+'/api/admin/catalog',{headers:auth});const variant=variants.rows.find(v=>v.sku==='OR5-GOLD-6');assert.ok(variant);
 await json(admin+'/api/admin/variants/OR5-GOLD-6',{method:'PATCH',headers:auth,body:JSON.stringify({revision:variant.revision,retail_price_cents:12345,stock_quantity:2,source_note:'Disposable CI price and stock fixture'})});
 const audit=await json(admin+'/api/admin/audit',{headers:readHeaders});
 assert.deepEqual(audit.map(event=>event.kind).sort(),['editorial','media','variant']);
 assert.ok(!JSON.stringify(audit).includes('Integration fixture review'));
 const comparison=await json(admin+'/api/admin/inventory',{headers:auth});
 assert.equal(comparison.rows.find(row=>row.sku==='OR5-GOLD-6').status,'mismatch');
 const pricedPage=await fetch(store+'/oura-ring-5/gold');
 assert.equal(pricedPage.status,200);
 assert.ok((await pricedPage.text()).includes('Size 6, draft price $123.45'));
 const quote=await json(store+'/api/preview/quote',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({items:[{id:'gold',size:6,qty:2}]})});
 assert.equal(quote.draft_subtotal_cents,24690);assert.equal(quote.price_source,'postgresql-draft');assert.equal(quote.checkout_available,false);assert.equal(quote.inventory_verified,false);
 const checkout=await json(store+'/api/checkout/preview',{method:'POST',headers:{'Content-Type':'application/json'},
  body:JSON.stringify({items:[{id:'gold',size:6,qty:2,price:1}],destination:{country:'US',state:'PA',postalCode:'19001'}})});
 assert.equal(checkout.draft_subtotal_cents,quote.draft_subtotal_cents);
 assert.equal(checkout.payment_available,false);
 assert.equal(checkout.order_confirmed,false);
 const concurrentQuotes=await Promise.all(Array.from({length:12},()=>json(store+'/api/preview/quote',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({items:[{id:'gold',size:6,qty:2}]})})));
 for(const q of concurrentQuotes){
  assert.equal(q.draft_subtotal_cents,24690);
  assert.equal(q.checkout_available,false);
  assert.equal(q.inventory_verified,false);
 }
 const after=await json(admin+'/api/admin/catalog',{headers:auth});
 assert.equal(after.rows.find(v=>v.sku==='OR5-GOLD-6').retail_price_cents,12345);
 console.log('Concurrent quote consistency and non-mutation verified');
 const timings=[];
 for(let batch=0;batch<10;batch++){
  await Promise.all(Array.from({length:12},async()=>{
   const started=performance.now();
   const q=await json(store+'/api/preview/quote',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({items:[{id:'gold',size:6,qty:2}]})});
   assert.equal(q.draft_subtotal_cents,24690);
   assert.equal(q.checkout_available,false);
   assert.equal(q.inventory_verified,false);
   timings.push(performance.now()-started);
  }));
 }
 timings.sort((a,b)=>a-b);
 console.log(JSON.stringify({test:'bounded-quote-load',requests:timings.length,concurrency:12,p50_ms:Math.round(timings[59]),p95_ms:Math.round(timings[113]),max_ms:Math.round(timings[119])}));
 const stopped=new Promise(resolve=>sf.once('exit',resolve));
 sf.kill('SIGTERM');
 await Promise.race([stopped,delay(10000).then(()=>{if(sf.exitCode===null&&sf.signalCode===null)throw Error('Storefront shutdown timed out');})]);
 const restarted=start('storefront',['node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','3180'],{PAYLOAD_INTERNAL_URL:cms,PAYLOAD_READER_KEY:readerKey,DRAFT_CATALOG_URL:admin+'/api/internal/catalog',PORT:'3180',RAILWAY_PRIVATE_DOMAIN:'storefront.railway.internal'});
 await ready(store+'/api/healthz',restarted);
 const recovered=await json(store+'/api/preview/quote',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({items:[{id:'gold',size:6,qty:2}]})});
 assert.equal(recovered.draft_subtotal_cents,24690);
 assert.equal(recovered.checkout_available,false);
 console.log('Storefront restart and persisted pricing verified');
 const adminStopped=new Promise(resolve=>a.once('exit',resolve));
 a.kill('SIGTERM');
 await Promise.race([adminStopped,delay(10000).then(()=>{if(a.exitCode===null&&a.signalCode===null)throw Error('Admin shutdown timed out');})]);
 const outage=await fetch(store+'/api/preview/quote',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({items:[{id:'gold',size:6,qty:2}]}),signal:AbortSignal.timeout(15000)});
 if(outage.ok){
  const fallback=await outage.json();
  assert.equal(fallback.checkout_available,false);
  assert.equal(fallback.inventory_verified,false);
 }else{assert.ok(outage.status>=400);}
 const adminRecovered=start('.',['admin-server.mjs'],{ADMIN_MODE:'railway-private',PORT:'8080',RAILWAY_PRIVATE_DOMAIN:'draft-admin.railway.internal',ADMIN_ACCESS_TOKEN:adminToken,ADMIN_READER_TOKEN:readerToken,DRAFT_STORAGE:'postgres',DATABASE_URL:db('wearable_catalog'),DRAFT_CATALOG_READ_ENABLED:'true',MEDUSA_INTERNAL_URL:medusa,MEDUSA_INTERNAL_READ_TOKEN:medusaToken,PAYLOAD_INTERNAL_URL:cms,PAYLOAD_READER_KEY:readerKey});
 await ready(admin+'/healthz',adminRecovered);
 const afterOutage=await json(store+'/api/preview/quote',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({items:[{id:'gold',size:6,qty:2}]})});
 assert.equal(afterOutage.draft_subtotal_cents,24690);
 assert.equal(afterOutage.checkout_available,false);
 console.log('Admin outage safety and restart recovery verified');
 for(const items of [[],[{id:'gold',size:6,qty:-1}],[{id:'gold',size:6,qty:1.5}],[{id:'not-a-product',size:6,qty:1}]]){
  const invalid=await fetch(store+'/api/preview/quote',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({items}),signal:AbortSignal.timeout(12000)});
  assert.ok(invalid.status<500,'Invalid cart must not crash quote API');
  if(invalid.ok){const result=await invalid.json();assert.equal(result.checkout_available,false);assert.equal(result.inventory_verified,false);}
 }
 console.log('Malformed cart requests cannot enable checkout');
 const stale=await fetch(admin+'/api/admin/variants/OR5-GOLD-6',{method:'PATCH',headers:auth,body:JSON.stringify({revision:variant.revision,retail_price_cents:1,source_note:'Stale CI fixture'}),signal:AbortSignal.timeout(12000)});
 assert.ok([400,409,412,422].includes(stale.status),'Stale catalog write must be rejected');
 const protectedQuote=await json(store+'/api/preview/quote',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({items:[{id:'gold',size:6,qty:2}]})});
 assert.equal(protectedQuote.draft_subtotal_cents,24690);
 console.log('Stale catalog revision cannot overwrite current pricing');
 const {Pool}=await import('pg');
 const {executeSandboxPayment}=await import('../src/sandbox-payment-ledger.mjs');
 const paymentPool=new Pool({connectionString:db('wearable_catalog')});
 process.env.SANDBOX_PAYMENT_TEST='true';
 try{
  await paymentPool.query(readFileSync('db/payment-operations.sql','utf8'));
  const request={orderId:'ci-order',operationId:'capture-1',operation:'capture',amountCents:1000,currency:'usd'};
  const results=await Promise.all(Array.from({length:8},()=>executeSandboxPayment(paymentPool,request)));
  for(const result of results)assert.deepEqual(result,results[0]);
  await assert.rejects(()=>executeSandboxPayment(paymentPool,{...request,amountCents:2000}));
  const refund={...request,operation:'refund',operationId:'refund-1',amountCents:700};
  const refunds=await Promise.allSettled([executeSandboxPayment(paymentPool,refund),executeSandboxPayment(paymentPool,{...refund,operationId:'refund-2'})]);
  assert.equal(refunds.filter(x=>x.status==='fulfilled').length,1);
  const account=(await paymentPool.query('SELECT captured_cents,refunded_cents FROM sandbox_payment_accounts WHERE order_id=$1',['ci-order'])).rows[0];
  assert.equal(Number(account.captured_cents),1000);assert.equal(Number(account.refunded_cents),700);
  console.log('Sandbox capture replay and concurrent refund bounds verified');
  const {createHmac}=await import('node:crypto');
  const {processSandboxCheckoutEvent}=await import('../src/sandbox-checkout-events.mjs');
  await paymentPool.query(readFileSync('db/sandbox-checkout-events.sql','utf8'));
  await paymentPool.query("INSERT INTO sandbox_checkout_orders(order_id,payment_intent_id,amount_cents) VALUES('checkout-fixture','pi_fixture',1000)");
  const eventInput=(id,amount)=>{const secret='whsec_ci_fixture',now=Date.now(),t=Math.floor(now/1000),rawBody=JSON.stringify({id,type:'payment_intent.succeeded',livemode:false,data:{object:{id:'pi_fixture',livemode:false,status:'succeeded',currency:'usd',amount_received:amount}}});return {secret,now,rawBody,signature:'t='+t+',v1='+createHmac('sha256',secret).update(t+'.'+rawBody).digest('hex')};};
  await assert.rejects(()=>processSandboxCheckoutEvent(paymentPool,eventInput('evt_wrong',999)));
  const event=eventInput('evt_valid',1000);
  const confirmations=await Promise.all([processSandboxCheckoutEvent(paymentPool,event),processSandboxCheckoutEvent(paymentPool,event)]);
  assert.equal(confirmations.filter(x=>x.duplicate).length,1);
  assert.equal((await paymentPool.query("SELECT status FROM sandbox_checkout_orders WHERE order_id='checkout-fixture'")).rows[0].status,'paid');
  assert.equal((await paymentPool.query("SELECT count(*)::int AS count FROM sandbox_webhook_inbox")).rows[0].count,1);
  console.log('Sandbox webhook deduplication and order confirmation verified');

 }finally{await paymentPool.end();delete process.env.SANDBOX_PAYMENT_TEST;}
 await verifyCustomerAccounts({medusaEnv,customerDatabase:db('wearable_catalog')});
 const backupDir=mkdtempSync(join(tmpdir(),'wearable-ci-backup-'));
 const backup=join(backupDir,'catalog.dump');
 const restoredDb='wearable_catalog_restore_ci_'+randomBytes(8).toString('hex');
 let createdRestoreDatabase=false;
 try{
  execFileSync('pg_dump',['--format=custom','--file='+backup,db('wearable_catalog')],{timeout:60000});
  execFileSync('createdb',['--maintenance-db='+db('postgres'),restoredDb],{timeout:30000});
  createdRestoreDatabase=true;
  execFileSync('pg_restore',['--exit-on-error','--no-owner','--no-privileges','--dbname='+db(restoredDb),backup],{timeout:60000});
  const dump=name=>execFileSync('pg_dump',['--data-only','--no-owner','--no-privileges',db(name)],{encoding:'utf8',timeout:60000}).split('\n').filter(line=>!line.startsWith('\\restrict ')&&!line.startsWith('\\unrestrict ')).join('\n');
  const digest=name=>createHash('sha256').update(dump(name)).digest('hex');
  assert.equal(digest(restoredDb),digest('wearable_catalog'),'Restored catalog data must match source');
  console.log('Disposable catalog backup and restore verified');
 }finally{
  try{if(createdRestoreDatabase)execFileSync('dropdb',['--if-exists','--maintenance-db='+db('postgres'),restoredDb],{timeout:30000});}finally{rmSync(backupDir,{recursive:true,force:true});}
 }
 console.log('Full stack verified: real Medusa and Payload HTTP, PostgreSQL admin edits, CMS comparison, storefront editorial and current-price quote, anonymous denial, checkout disabled');
}finally{for(const c of children.reverse())c.kill('SIGTERM');}
