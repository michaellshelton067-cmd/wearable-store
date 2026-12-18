import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHmac} from 'node:crypto';
import pg from 'pg';
import {providerReport} from '../src/provider-report.mjs';
import {saveQuote,beginPayment,reconcile,refundPayment,acceptDelivery} from '../src/provider-payments.mjs';

test('durable ownership, provider lock, replay, recovery and concurrent refunds',async()=>{
 const url=new URL(process.env.PAYMENT_TEST_URL);
 assert.equal(url.hostname,'127.0.0.1');
 assert.equal(url.pathname,'/wearable_payments_ci');
 const pool=new pg.Pool({connectionString:url.href});
 try{
  const ddl=await readFile(new URL('../db/provider-payments.sql',import.meta.url),'utf8');
  await pool.query(ddl);await pool.query(ddl);
  await pool.query(await readFile(new URL('../db/sandbox-checkout-events.sql',import.meta.url),'utf8'));
  await pool.query(ddl);
  await pool.query('SELECT event_id FROM sandbox_webhook_inbox LIMIT 0');
  await pool.query('SELECT payment_id FROM sandbox_provider_deliveries LIMIT 0');
  let timeout=true,refunds=0,inspections=0;
  const gateway={methods:['stripe','paypal'],async start(row){
   assert.equal(row.amount,1250);
   if(timeout){timeout=false;throw Error('timeout');}
   return {remote:'pi_'+row.id,clientSecret:'not-persisted'};
  },async inspect(){inspections++;return {state:'paid',capture:'ch_'+id};},
  async refund(){refunds++;return {id:'re_'+id,done:true};}};
  const quote={sandbox:true,total_cents:1250,expires_at:Date.now()+60000};
  await assert.rejects(saveQuote(pool,'owner',{...quote,expires_at:0},gateway.methods));
  const {id}=await saveQuote(pool,'owner',quote,gateway.methods);
  const input={id,provider:'stripe',customerId:'owner',amount:1};
  await assert.rejects(beginPayment(pool,gateway,{...input,customerId:'other'}));
  await assert.rejects(beginPayment(pool,gateway,input),/timeout/);
  await assert.rejects(beginPayment(pool,gateway,{...input,provider:'paypal'}));
  await beginPayment(pool,gateway,input);
  await assert.rejects(reconcile(pool,gateway,id,{customerId:'other'}));
  await assert.rejects(refundPayment(pool,gateway,id));
  const env={STRIPE_TEST_WEBHOOK_SECRET:'whsec_fixture'};
  const t=Math.floor(Date.now()/1000);
  const raw=JSON.stringify({id:'evt_'+id,livemode:false,type:'payment_intent.succeeded',data:{object:{livemode:false,id:'pi_'+id}}});
  const mac=createHmac('sha256',env.STRIPE_TEST_WEBHOOK_SECRET).update(t+'.'+raw).digest('hex');
  const deliver=body=>acceptDelivery(pool,gateway,'stripe',new Headers({'stripe-signature':'t='+t+',v1='+mac}),body,env);
  await assert.rejects(deliver(raw+' '));
  const results=await Promise.all([deliver(raw),deliver(raw)]);
  assert.equal(results.filter(r=>r.duplicate).length,1);assert.equal(inspections,1);
  const responses=await Promise.all(Array.from({length:6},()=>refundPayment(pool,gateway,id)));
  assert.equal(refunds,1);assert.ok(responses.every(x=>x.state==='refunded'));
  await assert.rejects(reconcile(pool,gateway,id));
  const stored=(await pool.query('SELECT * FROM sandbox_payments WHERE id=$1',[id])).rows[0];
  const entry=(await providerReport(pool)).find(item=>item.id===id);
  assert.equal(entry.state,'refunded');
  assert.equal(entry.amount,1250);
  assert.deepEqual(entry.history.map(e=>e.kind),['refunded','refunding','paid','pending']);
  assert.doesNotMatch(JSON.stringify(entry),/owner|customer_id|remote_id|refund_id|capture_id|delivery/);
  assert.equal(stored.state,'refunded');assert.ok(!JSON.stringify(stored).includes('not-persisted'));
 }finally{await pool.end();}
});

test('verified webhook retries, dead letters, conflicting payloads and audited editor replay',async()=>{
 const url=new URL(process.env.PAYMENT_TEST_URL);
 assert.equal(url.hostname,'127.0.0.1');assert.equal(url.pathname,'/wearable_payments_ci');
 const pool=new pg.Pool({connectionString:url.href});
 try{
  const {processDelivery}=await import('../src/provider-payments.mjs');
  const id=await saveQuote(pool,'owner',{sandbox:true,total_cents:1250,expires_at:Date.now()+60000},['stripe']);
  let down=true,calls=0;
  const gateway={methods:['stripe'],start:async()=>({remote:'pi_'+id.id}),inspect:async()=>{
   calls++;
   if(down)throw Error('private fixture');
   return {state:'paid',capture:'ch_'+id.id};
  }};
  await beginPayment(pool,gateway,{id:id.id,provider:'stripe',customerId:'owner'});
  const env={STRIPE_TEST_WEBHOOK_SECRET:'whsec_fixture'};
  const event={id:'evt_'+id.id,livemode:false,type:'payment_intent.succeeded',data:{object:{livemode:false,id:'pi_'+id.id}}};
  const send=async data=>{
   const raw=JSON.stringify(data),t=Math.floor(Date.now()/1000);
   const mac=createHmac('sha256',env.STRIPE_TEST_WEBHOOK_SECRET).update(t+'.'+raw).digest('hex');
   return acceptDelivery(pool,gateway,'stripe',new Headers({'stripe-signature':'t='+t+',v1='+mac}),raw,env);
  };
  assert.ok((await send(event)).retry);
  await assert.rejects(send({...event,type:'payment_intent.canceled'}));
  assert.ok((await send(event)).retry);
  assert.equal(calls,1);
  for(let i=0;i<2;i++){
   await pool.query('UPDATE sandbox_provider_deliveries SET retry_at=now() WHERE payment_id=$1',[id.id]);
   await send(event);
  }
  assert.ok((await send(event)).dead);
  assert.equal(calls,3);
  const item=(await pool.query('SELECT * FROM sandbox_provider_deliveries WHERE payment_id=$1',[id.id])).rows[0];
  assert.equal(item.status,'dead');
  assert.ok(!JSON.stringify(item).includes('private fixture'));
  down=false;
  await processDelivery(pool,gateway,id.id,item.id,true);
  assert.ok((await send(event)).duplicate);
  assert.equal(calls,4);
  const events=(await pool.query('SELECT kind FROM sandbox_payment_events WHERE payment_id=$1 ORDER BY id',[id.id])).rows.map(r=>r.kind);
  assert.deepEqual(events.slice(-3),['webhook.editor_replay_requested','paid','webhook.editor_replay_processed']);
 }finally{await pool.end();}
});
