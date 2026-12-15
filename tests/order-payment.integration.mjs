import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import pg from 'pg';
import {initializeDraftSchema,transaction} from '../src/postgres-drafts.mjs';
import {bindOrder,syncCapture,recheckOrders,settleOrder} from '../src/order-payment.mjs';
import {beginPayment,refundPayment,reconcile} from '../src/provider-payments.mjs';
import {chooseManual,manualSettings,saveManual} from '../src/manual-methods.mjs';

test('abrupt worker exit disconnects the catalog transaction and a new worker reuses the committed receipt',async()=>{
 const url=new URL(process.env.GATEWAY_TEST_URL);
 assert.equal(url.hostname,'127.0.0.1');assert.equal(url.pathname,'/wearable_gateway_ci');
 const schema='restart_'+randomUUID().replaceAll('-','');
 const id=randomUUID();
 const pool=new pg.Pool({connectionString:url.href,options:'-c search_path='+schema});
 try{
  await pool.query('CREATE SCHEMA '+schema);
  await pool.query(await readFile(new URL('../db/provider-payments.sql',import.meta.url),'utf8'));
  await pool.query('CREATE TABLE receipts(marker text PRIMARY KEY)');
  await pool.query(`INSERT INTO sandbox_payments(id,customer_id,amount,expires_at,medusa_order_id,order_number,provider,remote_id,state,capture_id)
   VALUES($1,'owner',1234,now(),'order_restart',11,'stripe','pi_restart','paid','ch_restart')`,[id]);
  const worker=`
   import pg from 'pg';
   import {syncCapture} from './src/order-payment.mjs';
   const pool=new pg.Pool({connectionString:process.env.GATEWAY_TEST_URL,options:'-c search_path='+process.env.TEST_SCHEMA});
   await syncCapture(pool,{inspect:async()=>({state:'paid',capture:'ch_restart'})},process.env.TEST_ID,async receipt=>{
    await pool.query('INSERT INTO receipts VALUES($1) ON CONFLICT DO NOTHING',[receipt.marker]);
    if(process.env.TEST_INTERRUPT==='yes')process.exit(42);
   });
   await pool.end();
  `;
  const run=interrupt=>spawnSync(process.execPath,['--input-type=module','-e',worker],{
   env:{...process.env,TEST_SCHEMA:schema,TEST_ID:id,TEST_INTERRUPT:interrupt},timeout:15000
  }).status;
  assert.equal(run('yes'),42);
  assert.equal((await pool.query('SELECT synced_at FROM sandbox_payments')).rows[0].synced_at,null);
  assert.equal(run('no'),0);
  assert.equal((await pool.query('SELECT * FROM receipts')).rowCount,1);
  assert.equal((await pool.query("SELECT * FROM sandbox_payment_events WHERE kind='medusa.capture_recorded'")).rowCount,1);
 }finally{
  try{await pool.query('DROP SCHEMA IF EXISTS '+schema+' CASCADE');}finally{await pool.end();}
 }
});

test('bounded order rechecks isolate failures, defer retries and never request capture',async()=>{
 const url=new URL(process.env.GATEWAY_TEST_URL);
 assert.equal(url.hostname,'127.0.0.1');assert.equal(url.pathname,'/wearable_gateway_ci');
 const schema='batch_'+randomUUID().replaceAll('-','');
 const pool=new pg.Pool({connectionString:url.href,options:'-c search_path='+schema});
 try{
  await pool.query('CREATE SCHEMA '+schema);
  await pool.query(await readFile(new URL('../db/provider-payments.sql',import.meta.url),'utf8'));
  await pool.query(`INSERT INTO sandbox_payments(id,customer_id,amount,expires_at,medusa_order_id,order_number,provider,remote_id,state,updated_at)
   SELECT gen_random_uuid(),'owner',1234,now()-interval '1 hour','order_'||i,i,'stripe','pi_'||i,'pending',now()+i*interval '1 second'
   FROM generate_series(1,12) i`);
  let delayed=true;
  const applied=[];
  const gateway={inspect:async(row,capture)=>{
   assert.ok(!capture);
   if(delayed&&row.remote_id==='pi_1')throw Error('sensitive detail');
   if(delayed&&row.remote_id==='pi_2')return {state:'pending'};
   return {state:'paid',capture:'ch_'+row.remote_id};
  }};
  const run=()=>recheckOrders(pool,gateway,async receipt=>{applied.push(receipt.orderId);});
  assert.deepEqual(await run(),{pending:1,review:1,synchronized:8,duplicate:0});
  assert.equal((await pool.query("SELECT count(*)::int AS n FROM sandbox_payment_events WHERE kind='medusa.recheck_review'")).rows[0].n,1);
  assert.equal((await run()).synchronized,2);
  assert.equal(applied.length,10);
  delayed=false;
  await pool.query('UPDATE sandbox_payments SET recheck_at=now()');
  await Promise.all([run(),run()]);
  assert.equal(applied.length,12);
  assert.equal(new Set(applied).size,12);
 }finally{
  try{await pool.query('DROP SCHEMA IF EXISTS '+schema+' CASCADE');}finally{await pool.end();}
 }
});

test('manual and online paths cannot compete for the same order',async()=>{
 const url=new URL(process.env.GATEWAY_TEST_URL);
 assert.equal(url.hostname,'127.0.0.1');assert.equal(url.pathname,'/wearable_gateway_ci');
 const pool=new pg.Pool({connectionString:url.href});
 try{
  await initializeDraftSchema(pool);
  await pool.query(await readFile(new URL('../db/provider-payments.sql',import.meta.url),'utf8'));
  const order={id:'order_'+randomUUID(),number:88,total:12.34,currency:'usd',status:'pending',payment:'not_paid',fulfillment:'not_fulfilled'};
  const initial=await manualSettings(pool);
  const settings=await transaction(pool,c=>saveManual(c,{revision:initial.revision,methods:initial.methods.map(m=>({...m,enabled:true,instructions:'Synthetic'}))}));
  const gateway={methods:['stripe'],start:async()=>({remote:'pi_'+randomUUID()})};
  const one=await bindOrder(pool,'owner',order,gateway);
  await assert.rejects(bindOrder(pool,'other',order,gateway));
  await assert.rejects(bindOrder(pool,'owner',{...order,total:70},gateway));
  await chooseManual(pool,'owner',order,'check',settings.revision);
  await assert.rejects(beginPayment(pool,gateway,{id:one.id,provider:'stripe',customerId:'owner'}));
  await assert.rejects(bindOrder(pool,'owner',order,gateway));
  const second={...order,id:'order_'+randomUUID(),number:89};
  const two=await bindOrder(pool,'owner',second,gateway);
  await beginPayment(pool,gateway,{id:two.id,provider:'stripe',customerId:'owner'});
  await assert.rejects(chooseManual(pool,'owner',second,'bank',settings.revision));
  await assert.rejects(syncCapture(pool,gateway,two.id,()=>assert.fail()));
  await assert.rejects(refundPayment(pool,gateway,two.id));
  const capture='ch_'+randomUUID();
  gateway.inspect=async()=>({state:'paid',capture});
  await reconcile(pool,gateway,two.id);
  let writes=0;
  const apply=async receipt=>{
   assert.equal(receipt.orderId,second.id);
   assert.equal(receipt.amount,1234);
   writes++;
  };
  await assert.rejects(syncCapture(pool,{inspect:async()=>({state:'paid',capture:'different'})},two.id,apply),/Capture mismatch/);
  const results=await Promise.all([syncCapture(pool,gateway,two.id,apply),syncCapture(pool,gateway,two.id,apply)]);
  assert.deepEqual(results.sort(),['duplicate','synchronized']);
  assert.equal(writes,1);
  await assert.rejects(refundPayment(pool,gateway,two.id));
  await transaction(pool,c=>saveManual(c,{revision:settings.revision,methods:initial.methods}));
 }finally{await pool.end();}
});

test('authorization recovery, conflicting commands, stale events and refund replay',async()=>{
 const url=new URL(process.env.GATEWAY_TEST_URL);
 assert.equal(url.hostname,'127.0.0.1');assert.equal(url.pathname,'/wearable_gateway_ci');
 const pool=new pg.Pool({connectionString:url.href});
 try{
  await pool.query(await readFile(new URL('../db/provider-payments.sql',import.meta.url),'utf8'));
  for(const action of ['capture','void']){
   const id=randomUUID(),delivery='stripe:'+id;
   await pool.query(`INSERT INTO sandbox_payments(id,customer_id,amount,expires_at,medusa_order_id,order_number,provider,remote_id,state,manual_capture)
    VALUES($1,'owner',1234,now(),$2,11,'stripe',$3,'pending',true)`,[id,'order_'+id,'pi_'+id]);
   const phases=[];
   const apply=async receipt=>{phases.push(receipt.phase)};
   let remote={state:'authorized'},writes=0;
   const gateway={inspect:async()=>remote,settle:async(row,op)=>{
    assert.equal(op,action);
    writes++;
    remote=op==='capture'?{state:'paid',capture:'ch_'+id}:{state:'canceled'};
    throw Error('lost response');
   }};
   await Promise.all([reconcile(pool,gateway,id,{delivery}),reconcile(pool,gateway,id,{delivery})]);
   await Promise.all([syncCapture(pool,gateway,id,apply),syncCapture(pool,gateway,id,apply)]);
   assert.deepEqual(phases,['authorization']);
   await assert.rejects(settleOrder(pool,gateway,id,action,apply),/lost response/);
   await assert.rejects(settleOrder(pool,gateway,id,action==='void'?'capture':'void',apply));
   await Promise.all([settleOrder(pool,gateway,id,action,apply),settleOrder(pool,gateway,id,action,apply)]);
   assert.equal(writes,1);
   assert.equal(phases.filter(x=>x===action).length,1);
   await assert.rejects(reconcile(pool,{inspect:async()=>({state:'authorized'})},id,{delivery:delivery+'late'}));
   if(action==='void')continue;
   for(const refunded of [200,1234]){
    remote={...remote,state:refunded===1234?'refunded':'paid',refunded};
    await reconcile(pool,gateway,id);
    await Promise.all([syncCapture(pool,gateway,id,apply),syncCapture(pool,gateway,id,apply)]);
   }
   assert.equal(phases.filter(x=>x==='refund').length,2);
   assert.equal((await pool.query('SELECT native_refunded FROM sandbox_payments WHERE id=$1',[id])).rows[0].native_refunded,1234);
  }
 }finally{await pool.end();}
});

test('owned retries rotate, expire, revoke, serialize redemption and retain the provider',async()=>{
 const {paymentAccess}=await import('../src/payment-access.mjs');
 const url=new URL(process.env.GATEWAY_TEST_URL);
 assert.equal(url.hostname,'127.0.0.1');assert.equal(url.pathname,'/wearable_gateway_ci');
 const pool=new pg.Pool({connectionString:url.href});
 try{
  const order={id:'order_'+randomUUID(),number:93,total:12.34,currency:'usd',status:'pending',payment:'not_paid',fulfillment:'not_fulfilled'};
  let state={state:'pending',recovery:'declined'};
  const gateway={methods:['stripe','paypal'],start:async()=>({remote:'pi_'+randomUUID()}),inspect:async()=>state};
  const {id}=await bindOrder(pool,'owner',order,gateway);
  await beginPayment(pool,gateway,{id,provider:'stripe',customerId:'owner'});
  await reconcile(pool,gateway,id);
  await pool.query('UPDATE sandbox_payments SET expires_at=now() WHERE id=$1',[id]);
  const access=(action,token)=>paymentAccess(pool,gateway,'owner',order,action,token);
  const first=await access('issue');
  const stored=(await pool.query('SELECT * FROM sandbox_payments WHERE id=$1',[id])).rows[0];
  assert.equal(stored.recovery_status,'declined');
  assert.ok(!JSON.stringify(stored).includes(first.token));
  const second=await access('issue');
  await assert.rejects(access('redeem',first.token));
  await assert.rejects(paymentAccess(pool,gateway,'other',order,'redeem',second.token));
  await assert.rejects(paymentAccess(pool,gateway,'owner',{...order,total:14},'redeem',second.token));
  await access('cancel');
  await assert.rejects(access('redeem',second.token));
  const expired=await access('issue');
  await pool.query('UPDATE sandbox_payments SET access_until=now() WHERE id=$1',[id]);
  await assert.rejects(access('redeem',expired.token));
  const valid=await access('issue');
  state={state:'pending',recovery:'processing'};
  await assert.rejects(access('redeem',valid.token));
  state={state:'pending',recovery:'incomplete'};
  const winners=(await Promise.allSettled([access('redeem',valid.token),access('redeem',valid.token)])).filter(r=>r.status==='fulfilled');
  assert.equal(winners.length,1);
  assert.equal(winners[0].value.id,id);
  assert.deepEqual(winners[0].value.methods,['stripe']);
  state={state:'paid',capture:'ch_'+id};
  await assert.rejects(access('issue'));
 }finally{await pool.end();}
});

test('an owned order link resumes one attempt, appears in the admin and loses access on manual selection',async()=>{
 const {paymentAccess}=await import('../src/payment-access.mjs');
 const {transactionAdmin}=await import('../src/transaction-admin.mjs');
 const url=new URL(process.env.GATEWAY_TEST_URL);
 assert.equal(url.hostname,'127.0.0.1');assert.equal(url.pathname,'/wearable_gateway_ci');
 const pool=new pg.Pool({connectionString:url.href});
 const order={id:'order_'+randomUUID(),number:94,total:12.34,currency:'usd',status:'pending',payment:'not_paid',fulfillment:'not_fulfilled'};
 const gateway={methods:['stripe'],start:async()=>({remote:'pi_'+randomUUID()}),inspect:async row=>({state:'paid',capture:'ch_'+row.id})};
 const access=(action,token)=>paymentAccess(pool,gateway,'owner',order,action,token);
 try{
  const first=await bindOrder(pool,'owner',order,gateway);
  const link=await access('create');
  const tx=transactionAdmin(pool);
  const visible=await tx.list({state:'quoted',query:first.id},false);
  assert.equal(visible.count,1);
  assert.ok(!JSON.stringify(await tx.detail(first.id,false)).includes(link.token));
  await assert.rejects(access('redeem','a'.repeat(64)));
  const resumed=await access('redeem',link.token);
  assert.equal(resumed.id,first.id);
  await beginPayment(pool,gateway,{id:first.id,customerId:'owner',provider:'stripe'});
  await assert.rejects(access('create'));
  await reconcile(pool,gateway,first.id);
  let writes=0;
  await Promise.all([1,2].map(()=>syncCapture(pool,gateway,first.id,async()=>{writes++;})));
  assert.equal(writes,1);
  await assert.rejects(access('redeem',link.token));
  const detail=await tx.detail(first.id,false);
  for(const kind of ['access.payment_link_issued','access.rejected','access.redeemed','medusa.capture_recorded'])
   assert.equal(detail.history.filter(entry=>entry.kind===kind).length,1);
  order.id='order_'+randomUUID();
  const second=await bindOrder(pool,'owner',order,gateway);
  const pending=await access('create');
  const initial=await manualSettings(pool);
  const settings=await transaction(pool,c=>saveManual(c,{revision:initial.revision,methods:initial.methods.map(m=>({...m,enabled:true,instructions:'Synthetic'}))}));
  try{
   await chooseManual(pool,'owner',order,'bank',settings.revision);
   await assert.rejects(access('redeem',pending.token));
   assert.equal((await tx.detail(second.id,true)).access_until,null);
  }finally{await transaction(pool,c=>saveManual(c,{revision:settings.revision,methods:initial.methods}));}
 }finally{await pool.end();}
});
