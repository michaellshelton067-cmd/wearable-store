import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import pg from 'pg';
import {initializeDraftSchema,transaction} from '../src/postgres-drafts.mjs';
import {bindOrder,syncCapture} from '../src/order-payment.mjs';
import {beginPayment,refundPayment,reconcile} from '../src/provider-payments.mjs';
import {chooseManual,manualSettings,saveManual} from '../src/manual-methods.mjs';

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
