import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {execFile,spawn} from 'node:child_process';
import {promisify} from 'node:util';
import {readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';

export async function verifyCustomerAccounts({medusaEnv,customerDatabase,manualRevision,orderKey}){
 const connection=new URL(customerDatabase);
 if(process.env.CI!=='true'||process.env.STACK_CI_TEST!=='true'||process.env.RAILWAY_ENVIRONMENT_ID||
    connection.hostname!=='127.0.0.1'||connection.username!=='ci'||connection.pathname!=='/wearable_catalog')
  throw Error('Disposable CI database required');
 const origin='http://127.0.0.1:3181';
 const run='ci'+randomBytes(8).toString('hex');
 const file=join(tmpdir(),run+'.key');
 const password=randomBytes(24).toString('hex');
 const email=run+'@example.invalid';
 const fixture=phase=>promisify(execFile)(process.execPath,[
  'node_modules/@medusajs/cli/cli.js','exec','./src/scripts/customer-fixture-ci.ts'
 ],{cwd:'providers/medusa',timeout:240000,env:{...process.env,...medusaEnv,
   ACCOUNT_FIXTURE_ID:run,ACCOUNT_FIXTURE_PHASE:phase,TS_NODE_TRANSPILE_ONLY:'true'}});
 let server;
 try{
  await fixture('setup');
  server=spawn(process.execPath,['node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','3181'],{
   cwd:'storefront',stdio:'inherit',env:{...process.env,NODE_ENV:'production',CUSTOMER_AUTH_ENABLED:'true',
    ...(orderKey?{ORDER_PAYMENT_SANDBOX_ENABLED:'true',PAYMENT_SANDBOX_RUNTIME_KEY:orderKey}:{}),
    ...(manualRevision?{PAYMENT_SETTINGS_SOURCE:'admin',CHECKOUT_SANDBOX_ENABLED:'true',PAYMENTS_SANDBOX_ENABLED:'true'}:{}),
    CUSTOMER_DATABASE_URL:customerDatabase,CUSTOMER_ALLOWED_ORIGIN:origin,MEDUSA_CUSTOMER_URL:'http://127.0.0.1:9000',
    MEDUSA_PUBLISHABLE_KEY:readFileSync(file,'utf8')}
  });
  for(let i=0;i<60;i++){
   assert.equal(server.exitCode,null);
   const ready=await fetch(origin+'/account',{signal:AbortSignal.timeout(3000)}).catch(()=>null);
   if(ready?.ok){await ready.text();break;}
   await delay(500);
  }
  const post=(action,address=email,cookie='',source=origin)=>fetch(origin+'/api/account/'+action,{
   method:'POST',headers:{origin:source,'Content-Type':'application/json',cookie},
   body:JSON.stringify({email:address,password}),signal:AbortSignal.timeout(45000)});
  async function session(action,address){
   const response=await post(action,address);
   assert.equal(response.status,200,action+' failed with '+response.status);
   assert.deepEqual(await response.json(),{authenticated:true});
   const set=response.headers.get('set-cookie');
   assert.ok(set?.includes('HttpOnly')&&set.includes('Secure')&&set.startsWith('__Host-customer_session='));
   return set.split(';')[0];
  }
  async function orders(cookie){
   const response=await fetch(origin+'/orders',{headers:{cookie},signal:AbortSignal.timeout(20000)});
   assert.equal(response.status,200);
   assert.match(response.headers.get('cache-control')??'',/no-store/);
   const page=await response.text();
   assert.ok(!page.includes(cookie.split('=')[1])&&!page.includes(email));
   return page;
  }
  assert.equal((await post('register',email,'','https://other.example')).status,403);
  const owner=await session('register',email);
  const other=await session('register','other-'+email);
  await fixture('order');
  const ownerPage=await orders(owner);
  assert.match(ownerPage,/Order #/);
  if(manualRevision){
   const number=ownerPage.match(/Order #(?:<!-- -->)?(\d+)/)?.[1];
   assert.ok(number,'Missing Medusa order number');
   assert.match(ownerPage,/Test transfer/);
   const open=cookie=>fetch(origin+'/api/checkout/order?order='+number+'&amount=1',{method:'POST',headers:{cookie,origin}});
   if(orderKey){
    assert.match(ownerPage,/Open sandbox checkout/);
    assert.match(ownerPage,/Create private payment link/);
    const access=(cookie,action,token)=>fetch(origin+'/api/checkout/recovery?order='+number+'&action='+action,
     {method:'POST',headers:{cookie,origin,...(token?{'X-Payment-Access':token}:{})}});
    assert.equal((await access(other,'create')).status,403);
    const fresh=await access(owner,'create');
    assert.equal(fresh.status,200);
    const original=await fresh.json();
    assert.ok(/^[a-f0-9]{64}$/.test(original.token));
    assert.ok(!(await orders(owner)).includes(original.token));
    assert.equal((await open(other)).status,403);
    const one=await open(owner);
    assert.equal(one.status,200);
    const offer=await one.json();
    assert.equal(offer.amount,1000);
    assert.deepEqual(offer.methods,['stripe']);
    assert.ok(!JSON.stringify(offer).includes('sk_test_'));
    const issued=await access(owner,'issue');
    assert.equal(issued.status,200);
    assert.match(issued.headers.get('cache-control')||'',/no-store/);
    const {token}=await issued.json();
    assert.equal((await access(owner,'redeem',original.token)).status,403);
    assert.equal((await access(other,'redeem',token)).status,403);
    if(process.env.VERIFY_LINK_BROWSER==='true'){
     const {verifyLink}=await import('../storefront/scripts/verify-payment-link.mjs');
     await verifyLink({origin,owner,number,token,id:offer.id});
    }else{
     const resumed=await access(owner,'redeem',token);
     assert.equal(resumed.status,200);
     assert.equal((await resumed.json()).id,offer.id);
    }
    assert.equal((await access(owner,'redeem',token)).status,403);
    console.log('Verified single-use owned checkout recovery and cross-customer denial');
    console.log('Owned order checkout quoted the server total and denied a different customer');
   }
   const choose=(cookie,method,source=origin)=>fetch(origin+'/api/checkout/manual?order='+number+'&method='+method+'&revision='+manualRevision,{
    method:'POST',headers:{cookie,origin:source},signal:AbortSignal.timeout(30000)});
   assert.equal((await choose(other,'bank')).status,403);
   assert.equal((await choose(owner,'bank','https://other.example')).status,403);
   assert.equal((await choose(owner,'check')).status,403);
   assert.equal((await choose(owner,'bank')).status,200);
   assert.equal((await choose(owner,'bank')).status,200);
   assert.equal((await choose(owner,'cod')).status,403);
   const confirmed=await orders(owner);
   assert.match(confirmed,/Synthetic transfer instructions/);
   assert.match(confirmed,/Payment (?:<!-- -->)?not paid/);
   console.log('Owned unpaid Medusa order, manual selection, foreign denial and replay verified');
  }
  const empty=await orders(other);
  assert.match(empty,/No orders found/);
  assert.doesNotMatch(empty,/Order #/);
  assert.equal((await post('logout',email,owner,'https://other.example')).status,403);
  const logout=await post('logout',email,owner);
  assert.equal(logout.status,200);
  assert.match(logout.headers.get('set-cookie')??'',/Max-Age=0/);
  assert.match(await orders(owner),/Sign in to see/);
  const fresh=await session('login',email);
  assert.ok(fresh!==owner);
  assert.match(await orders(fresh),/Order #/);
  console.log('Verified native registration, owned orders, cross-account isolation, logout revocation and login');
 }finally{
  server?.kill();
  rmSync(file,{force:true});
 }
}
