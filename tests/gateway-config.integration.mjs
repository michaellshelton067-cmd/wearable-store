import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import pg from 'pg';
import {initializeDraftSchema,transaction} from '../src/postgres-drafts.mjs';
import {transactionAdmin} from '../src/transaction-admin.mjs';
import {paymentAdmin} from '../src/payment-admin.mjs';
import {checkoutGateway,capabilities} from '../src/gateway-config.mjs';
import {beginPayment,saveQuote} from '../src/provider-payments.mjs';
import {readFile} from 'node:fs/promises';

test('managed checkout uses only ready credentials, protects revisions and handles stale quotes',async()=>{
 const url=new URL(process.env.GATEWAY_TEST_URL);
 assert.equal(url.hostname,'127.0.0.1');
 assert.equal(url.pathname,'/wearable_gateway_ci');
 const pool=new pg.Pool({connectionString:url.href});
 const random=()=>randomBytes(32).toString('hex');
 const key=random(),env={PAYMENT_SETTINGS_SOURCE:'admin',PAYMENT_SANDBOX_RUNTIME_KEY:random()};
 const verify=async provider=>({id:provider==='stripe'?'acct_test':'APP-fake',chargesEnabled:true});
 const vault=paymentAdmin(pool,transaction,key,verify,env);
 try{
  await initializeDraftSchema(pool);
  await pool.query(await readFile(new URL('../db/provider-payments.sql',import.meta.url),'utf8'));
  const stripe={provider:'stripe',secret:'sk_test_'+random(),publicKey:'pk_test_'+random(),webhook:'whsec_'+random()};
  const paypal={provider:'paypal',secret:random(),clientId:random(),webhook:random()};
  for(const item of [stripe,paypal]){
   const {revision,account_id}= (await vault.status()).providers.find(p=>p.provider===item.provider);
   await vault.change({...item,action:account_id?'rotate':'connect',revision});
  }
  const before=await vault.status();
  for(const secret of [stripe.secret,paypal.secret,paypal.clientId,stripe.webhook,paypal.webhook,key,env.PAYMENT_SANDBOX_RUNTIME_KEY])
   assert.equal(JSON.stringify(before).includes(secret),false);
  const order=before.settings.configuration.sort((a,b)=>a.provider.localeCompare(b.provider));
  for(const item of order){item.enabled=true;item.title=item.provider+' title';item.express=false;}
  const request={revision:before.settings.revision,configuration:order};
  const concurrent=await Promise.allSettled([vault.settings(request),vault.settings(request)]);
  assert.equal(concurrent.filter(r=>r.status==='fulfilled').length,1);
  const first=request.revision+1;
  const fetchImpl=async(url,options)=>{
   assert.equal(url,'https://api.stripe.com/v1/payment_intents');
   assert.ok(options.headers.Authorization==='Bearer '+stripe.secret);
   assert.equal(options.body.get('amount'),'1234');
   return Response.json({id:'pi_'+nonce,livemode:false,currency:'usd',amount:1234,client_secret:'pi_'+nonce+'_secret_test'});
  };
  const nonce=random();
  const {gateway,verification}=await checkoutGateway(pool,env,fetchImpl);
  assert.deepEqual(gateway.methods,['paypal','stripe']);
  assert.equal(gateway.display.stripe.title,'stripe title');
  assert.equal(gateway.display.stripe.express,false);
  assert.ok(verification.PAYPAL_SANDBOX_WEBHOOK_ID===paypal.webhook);
  assert.ok(capabilities.paypal.includes('capture'));
  const quote=()=>saveQuote(pool,'owner',{sandbox:true,total_cents:1234,expires_at:Date.now()+60000},gateway.methods);
  const input={id:(await quote()).id,provider:'stripe',customerId:'owner',origin:'https://localhost'};
  const response=await beginPayment(pool,gateway,input);
  assert.equal(response.express,false);
  assert.equal(response.publicKey,stripe.publicKey);
  assert.equal(JSON.stringify(response).includes(stripe.secret),false);
  const monitor=transactionAdmin(pool,env,async(url,options)=>{
   assert.ok(url.startsWith('https://api.stripe.com/v1/payment_intents/pi_'));
   assert.equal(options.method,undefined);
   return Response.json({id:'pi_'+nonce,amount:1234,currency:'usd',livemode:false,status:'requires_payment_method'});
  });
  const checked=await monitor.verify(input.id);
  assert.equal(checked.state,'pending');
  assert.equal(checked.operations[0].outcome,'completed');
  const stale={...input,id:(await quote()).id};
  order.find(item=>item.provider==='stripe').enabled=false;
  await vault.settings({revision:first,configuration:order});
  await assert.rejects(beginPayment(pool,gateway,stale),/Configuration changed/);
  const disabled=await checkoutGateway(pool,{...env,STRIPE_TEST_SECRET_KEY:stripe.secret,STRIPE_TEST_PUBLIC_KEY:stripe.publicKey});
  assert.deepEqual(disabled.gateway.methods,['paypal']);
  await assert.rejects(beginPayment(pool,disabled.gateway,stale));
  await vault.settings({revision:first+1,restore:first});
  assert.deepEqual((await checkoutGateway(pool,env)).gateway.methods,['paypal','stripe']);
  const rotated={...stripe,secret:'sk_test_'+random()};
  const revision=before.providers.find(p=>p.provider==='stripe').revision;
  await vault.change({...rotated,revision,action:'rotate'});
  await assert.rejects(vault.settings({revision:first+3,restore:first}),/Revision conflict/);
  assert.ok((await checkoutGateway(pool,env)).verification.STRIPE_TEST_SECRET_KEY===rotated.secret);
  await assert.rejects(checkoutGateway(pool,{...env,PAYMENT_SANDBOX_RUNTIME_KEY:random()}));
  await assert.rejects(vault.change({...stripe,publicKey:'pk_live_'+random(),revision:revision+1,action:'rotate'}));
  await assert.rejects(vault.settings({revision:first+3,configuration:[]}));
  await assert.rejects(vault.change({provider:'stripe',revision:revision+1,action:'disconnect'}),/Unresolved gateway payments/);
  await assert.rejects(vault.change({...stripe,webhook:undefined,revision:revision+1,action:'rotate'}),/Incomplete rotation/);
  assert.ok(!(await vault.status()).providers.some(p=>p.account_id==='acct_test'));
 }finally{await pool.end();}
});
