import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import pg from 'pg';
import {initializeDraftSchema,transaction} from '../src/postgres-drafts.mjs';
import {bindOrder,syncCapture,recheckOrders} from '../src/order-payment.mjs';
import {beginPayment,refundPayment,reconcile} from '../src/provider-payments.mjs';
import {chooseManual,manualSettings,saveManual} from '../src/manual-methods.mjs';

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
