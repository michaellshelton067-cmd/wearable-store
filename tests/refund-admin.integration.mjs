import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,randomBytes,createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import pg from 'pg';
import {transaction,initializeDraftSchema} from '../src/postgres-drafts.mjs';
import {paymentAdmin} from '../src/payment-admin.mjs';
import {refundAdmin} from '../src/refund-admin.mjs';
import {refundPayment} from '../src/provider-payments.mjs';
import {syncCapture} from '../src/order-payment.mjs';

test('dual control, remaining balance, idempotent partial refunds and uncertain provider recovery',async()=>{
 const url=new URL(process.env.GATEWAY_TEST_URL);
 assert.equal(url.hostname,'127.0.0.1');
 assert.equal(url.pathname,'/wearable_gateway_ci');
 const pool=new pg.Pool({connectionString:url.href});
 const random=()=>randomBytes(32).toString('hex');
 const maker=random(),reviewer=random(),limited=random(),smallReviewer=random();
 const staff=(id,permission,token,limit=2000)=>({id,permission,limit,digest:createHash('sha256').update(token).digest('hex')});
 const env={PAYMENT_SETTINGS_SOURCE:'admin',PAYMENT_SANDBOX_RUNTIME_KEY:random(),PAYMENT_REFUND_STAFF:JSON.stringify([
  staff('operator','request',maker),staff('reviewer','review',reviewer),staff('limited','request',limited,50),staff('smallReviewer','review',smallReviewer,50)])};
 try{
  await initializeDraftSchema(pool);
  await pool.query(await readFile(new URL('../db/provider-payments.sql',import.meta.url),'utf8'));
  const vault=paymentAdmin(pool,transaction,random(),async p=>({id:p==='stripe'?'acct_test':'APP-fake',chargesEnabled:true}),env);
  const stripe=(await vault.status()).providers.find(p=>p.provider==='stripe');
  await vault.change({provider:'stripe',revision:stripe.revision,action:stripe.account_id?'rotate':'connect',
   secret:'sk_test_'+random(),publicKey:'pk_test_'+random(),webhook:'whsec_'+random()});
  const paypal=(await vault.status()).providers.find(p=>p.provider==='paypal');
  await vault.change({provider:'paypal',revision:paypal.revision,action:paypal.account_id?'rotate':'connect',
   secret:random(),clientId:random(),webhook:random()});
  const id=randomUUID(),remote='pi_'+id;
  await pool.query(`INSERT INTO sandbox_payments(id,customer_id,amount,expires_at,provider,remote_id,capture_id,state)
   VALUES($1,'owner',1000,now(),'stripe',$2,$3,'paid')`,[id,remote,'ch_'+id]);
  const calls=[];
  const service=refundAdmin(pool,transaction,env,async(url,opts)=>{
   assert.equal(url,'https://api.stripe.com/v1/refunds');
   const key=opts.headers['Idempotency-Key'];
   calls.push(key);
   if(calls.length===1)throw Error('Synthetic timeout');
   return Response.json({id:'re_'+key,payment_intent:remote,amount:Number(opts.body.get('amount')),currency:'usd',status:'succeeded'});
  });
  const request={action:'request',requestId:randomUUID(),amount:400,reason:'customer_request',token:maker};
  const change=values=>service.change(id,{...request,...values});
  await assert.rejects(change({token:limited}));
  await assert.rejects(change({amount:1001}));
  const requests=await Promise.allSettled([change({}),change({requestId:randomUUID()})]);
  assert.equal(requests.filter(x=>x.status==='fulfilled').length,1);
  const requestId=(await service.overview(id)).hold;
  await change({requestId});
  await assert.rejects(change({action:'approve',requestId}));
  await assert.rejects(change({action:'approve',requestId,token:smallReviewer}));
  await assert.rejects(refundPayment(pool,{},id));
  const approve={action:'approve',token:reviewer,requestId};
  await assert.rejects(change(approve));
  assert.equal((await service.overview(id)).remaining,0);
  await assert.rejects(change({...approve,action:'reject'}));
  const retry={...approve,action:'retry'};
  await Promise.all([change(retry),change(retry)]);
  assert.equal(calls.length,2);assert.equal(calls[0],calls[1]);
  assert.equal((await service.overview(id)).remaining,600);
  await assert.rejects(change({amount:601,requestId:randomUUID()}));
  const rejected=randomUUID();
  await change({amount:50,requestId:rejected});
  await change({...approve,requestId:rejected,action:'reject'});
  assert.equal((await service.overview(id)).remaining,600);
  const final=randomUUID();
  await change({amount:600,requestId:final});
  await change({...approve,requestId:final});
  const p=(await pool.query('SELECT state,refunded_minor FROM sandbox_payments WHERE id=$1',[id])).rows[0];
  assert.deepEqual(p,{state:'refunded',refunded_minor:1000});
  assert.equal(calls.length,3);
  assert.equal((await pool.query('SELECT actor FROM sandbox_refund_audit WHERE refund_id=$1 AND action=$2',[requestId,'uncertain'])).rows[0].actor,'reviewer');
  const linked=randomUUID(),operation=randomUUID();
  await pool.query(`INSERT INTO sandbox_payments(id,customer_id,amount,expires_at,provider,remote_id,capture_id,state,medusa_order_id,order_number)
   VALUES($1,'owner',1000,now(),'stripe',$2,$3,'paid',$4,42)`,[linked,'pi_'+linked,'ch_'+linked,'order_'+linked]);
  const managed=refundAdmin(pool,transaction,env,async(url,opts)=>{
   assert.equal(url,'https://api.stripe.com/v1/refunds');
   assert.equal(opts.body.get('payment_intent'),'pi_'+linked);
   return Response.json({id:'re_'+linked,payment_intent:'pi_'+linked,amount:400,currency:'usd',status:'succeeded'});
  });
  const start=()=>managed.change(linked,{...request,requestId:operation});
  await assert.rejects(start());
  const gateway={inspect:async row=>({state:'paid',capture:row.capture_id,refunded:row.refunded_minor})};
  const phases=[];
  const apply=async receipt=>{phases.push(receipt.phase);return {lines:[{id:'line_test',amount:400}]};};
  await syncCapture(pool,gateway,linked,apply);
  await assert.rejects(managed.change(linked,{...request,requestId:operation,lineId:'line_test',amount:401}));
  await managed.change(linked,{...request,requestId:operation,lineId:'line_test'});
  await managed.change(linked,{...approve,requestId:operation});
  assert.equal((await managed.overview(linked)).remaining,0);
  await syncCapture(pool,gateway,linked,apply);
  assert.equal((await managed.overview(linked)).remaining,600);
  assert.equal((await managed.overview(linked)).credits[0].amount,400);
  await assert.rejects(managed.change(linked,{...request,requestId:randomUUID(),lineId:'line_test',amount:1}));
  assert.deepEqual(phases,['capture','refund']);
 }finally{await pool.end();}
});
