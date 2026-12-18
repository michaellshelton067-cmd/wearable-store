import assert from 'node:assert/strict';
import {createHash,randomBytes,randomUUID} from 'node:crypto';
import {spawn} from 'node:child_process';
import pg from 'pg';
import {chromium} from 'playwright-core';
import {paymentAdmin} from '../../src/payment-admin.mjs';
import {initializeDraftSchema,transaction} from '../../src/postgres-drafts.mjs';
import {checkoutGateway} from '../../src/gateway-config.mjs';

const url=new URL(process.env.GATEWAY_TEST_URL);
assert.equal(url.hostname,'127.0.0.1');
assert.equal(url.pathname,'/wearable_gateway_ci');
const pool=new pg.Pool({connectionString:url.href});
const random=()=>randomBytes(32).toString('hex');
const config={PAYMENT_SETTINGS_SOURCE:'admin',PAYMENT_SANDBOX_RUNTIME_KEY:random(),PAYMENT_VAULT_KEY:random()};
const reader=random(),maker=random(),reviewer=random();
config.PAYMENT_REFUND_STAFF=JSON.stringify([maker,reviewer].map((token,i)=>({
 id:i?'reviewer':'requester',digest:createHash('sha256').update(token).digest('hex'),permission:i?'review':'request',limit:500
})));
let browser,child;
try{
 await initializeDraftSchema(pool);
 const vault=paymentAdmin(pool,transaction,config.PAYMENT_VAULT_KEY,
  async provider=>({id:provider==='stripe'?'acct_test':'APP-fake',chargesEnabled:true}),config);
 for(const row of (await vault.status()).providers){
  const keys=row.provider==='stripe'?{secret:'sk_test_'+random(),publicKey:'pk_test_'+random(),webhook:'whsec_'+random()}:
   {secret:random(),clientId:random(),webhook:random()};
  await vault.change({...keys,provider:row.provider,revision:row.revision,action:row.account_id?'rotate':'connect'});
 }
 const settings=(await vault.status()).settings;
 const setup=settings.configuration.map(item=>({...item,enabled:false}));
 await vault.settings({revision:settings.revision,configuration:setup});
 child=spawn(process.execPath,['admin-server.mjs'],{cwd:new URL('../../',import.meta.url),stdio:['ignore','pipe','pipe'],
  env:{...process.env,...config,PAYMENT_EXPORT_ENABLED:'true',ADMIN_MODE:'local',ADMIN_PORT:'0',DRAFT_STORAGE:'postgres',DATABASE_URL:url.href,ADMIN_READER_TOKEN:reader}});
 const [,base,token]=await new Promise((resolve,reject)=>{
  let output='';
  child.once('exit',()=>reject(Error('Admin startup failed')));
  child.stdout.on('data',data=>{
   output+=data;
   const match=output.match(/Private admin: (http:\/\/127\.0\.0\.1:\d+)\s+Session token: ([a-f0-9]{64})/);
   if(match)resolve(match);
  });
 });
 const endpoint=base+'/api/admin/payments/settings';
 for(const suffix of ['export','00000000-0000-4000-8000-000000000000/verify','00000000-0000-4000-8000-000000000000/replay']){
  const r=await fetch(base+'/api/admin/payments/transactions/'+suffix,{method:'POST',headers:{Authorization:'Bearer '+reader},body:'{}'});
  assert.equal(r.status,403);
 }
 for(const [auth,expected] of [['',401],[reader,403]]){
  const response=await fetch(endpoint,{method:'POST',headers:{Authorization:'Bearer '+auth},body:'{}'});
  assert.equal(response.status,expected);
 }
 browser=await chromium.launch({...(process.env.ADMIN_TEST_BROWSER?{executablePath:process.env.ADMIN_TEST_BROWSER}:{channel:process.platform==='win32'?'msedge':'chrome'}),headless:true});
 const page=await browser.newPage({viewport:{width:390,height:840}});
 page.setDefaultTimeout(10000);
 await page.goto(base+'/admin/settings/payments/stripe');
 await page.fill('#token',token);await page.click('#connect');
 await page.waitForSelector('[name=stripe-enabled]');
 assert.equal(await page.locator('[name=paypal-enabled]').count(),0);
 await page.check('[name=stripe-enabled]');
 await page.fill('[name=stripe-title]','Test card');
 const saved=async label=>{
  const done=page.waitForResponse(r=>r.url()===endpoint);
  await page.getByRole('button',{name:label,exact:true}).click();
  assert.equal((await done).status(),200);
  await page.getByText('Sandbox configuration saved.',{exact:true}).waitFor();
 };
 await saved('Save checkout settings');
 assert.equal((await checkoutGateway(pool,config)).gateway.display.stripe.title,'Test card');
 await page.click('#gateway-nav a[href$="/paypal"]');
 await page.check('[name=paypal-enabled]');
 await saved('Save checkout settings');
 const before=(await vault.status()).settings;
 await page.setViewportSize({width:1280,height:800});
 await page.click('#gateway-nav a[href$="/payments"]');
 await saved('Show '+(before.configuration[1].provider==='stripe'?'Stripe':'PayPal')+' first');
 assert.deepEqual((await checkoutGateway(pool,config)).gateway.methods,before.configuration.map(x=>x.provider).reverse());
 page.once('dialog',d=>d.accept());
 await saved('Restore revision '+before.revision);
 assert.deepEqual((await checkoutGateway(pool,config)).gateway.methods,before.configuration.map(x=>x.provider));
 await page.locator('#manual-settings details').first().locator('summary').click();
 await page.check('[name=bank-enabled]');
 await page.fill('[name=bank-instructions]','Use test payments only');
 await page.getByRole('button',{name:'Save manual methods'}).click();
 await page.getByText('Manual payment settings saved.',{exact:true}).waitFor();
 await page.locator('#manual-settings details').first().locator('summary').click();
 assert.ok(await page.isChecked('[name=bank-enabled]'));
 assert.equal(await page.inputValue('[name=bank-instructions]'),'Use test payments only');
 const installed=(await pool.query("SELECT to_regclass('public.sandbox_payments') AS table_name")).rows[0].table_name;
 if(installed&&(await pool.query('SELECT 1 FROM sandbox_payments WHERE provider IS NOT NULL LIMIT 1')).rowCount){
  await page.click('#payment-pages a[href$="/transactions"]');
  await page.locator('#transactions a').first().click();
  await page.getByText('Payment events',{exact:true}).waitFor();
  await page.getByText('Back to transactions',{exact:true}).click();
  const id=await page.locator('#transactions a').first().innerText();
  await page.fill('#transaction-search input',id);
  await page.click('#transactions-refresh');
  await page.waitForFunction(()=>document.querySelectorAll('#transactions tr').length===1);
  assert.ok(await page.isVisible('#tx-export'));
  page.once('dialog',dialog=>dialog.accept());
  const download=page.waitForEvent('download');
  await page.click('#tx-export');
  assert.equal((await download).suggestedFilename(),'sandbox-payments.csv');
  await (await download).delete();
  console.log('Transaction detail, search and export permission passed');
  const payment=randomUUID();
  await pool.query("INSERT INTO sandbox_payments(id,customer_id,provider,state,amount,remote_id,capture_id,expires_at) VALUES($1,'fixture','stripe','paid',500,$2,$3,now())",[payment,'pi_'+payment,'ch_'+payment]);
  await page.fill('#transaction-search input',payment);
  await page.click('#transactions-refresh');
  await page.getByText(payment,{exact:true}).click();
  await page.getByLabel('Refund amount (USD)').fill('1.50');
  await page.getByLabel('Requester credential').fill(maker);
  page.once('dialog',dialog=>dialog.accept());
  await page.getByRole('button',{name:'Request refund',exact:true}).click();
  await page.getByLabel('Reviewer credential').fill(reviewer);
  page.once('dialog',dialog=>dialog.accept());
  await page.getByRole('button',{name:'Reject request',exact:true}).click();
  await page.getByText('rejected / USD 1.50',{exact:false}).waitFor();
  assert.equal(await page.getByLabel('Refund amount (USD)').inputValue(),'5.00');
  console.log('Partial refund request, separate reviewer rejection and released balance passed');
 }
 console.log('Manual method changes persisted in the admin');
 console.log('Gateway setup pages, reader denial, sandbox presentation, ordering and rollback passed with synthetic accounts');
}finally{
 await browser?.close();
 child?.kill();
 await pool.end();
}
