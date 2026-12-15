import {randomUUID} from 'node:crypto';
import {manualEnabled} from './manual-methods.mjs';
import {reconcile} from './provider-payments.mjs';

// Claim only one row at a time. A crashed runner leaves a short cooldown.
// The payment lock and native receipt marker still guard the actual write.
export async function recheckOrders(pool,gateway,apply){
 const counts={pending:0,synchronized:0,duplicate:0,review:0};
 const seen=[];
 while(seen.length<10){
  const {rows:[row]}=await pool.query(`WITH candidate AS (
   SELECT id FROM sandbox_payments
   WHERE medusa_order_id IS NOT NULL AND remote_id IS NOT NULL AND refund_hold IS NULL
    AND (state IN ('pending','authorized') OR (state='canceled' AND voided_at IS NULL)
      OR state='paid' OR refunded_minor>native_refunded)
    AND (recheck_at IS NULL OR recheck_at<=now()) AND id<>ALL($1::uuid[])
   ORDER BY recheck_at NULLS FIRST,updated_at,id LIMIT 1 FOR UPDATE SKIP LOCKED
  ) UPDATE sandbox_payments p SET recheck_at=now()+interval '5 minutes'
   FROM candidate WHERE p.id=candidate.id RETURNING p.id,p.state`,[seen]);
  if(!row)break;
  seen.push(row.id);
  let stage='provider';
  try{
   const state=['pending','authorized','paid'].includes(row.state)?(await reconcile(pool,gateway,row.id)).state:row.state;
   if(state==='pending'){counts.pending++;continue;}
   if(!['authorized','paid','refunded','canceled'].includes(state))throw Error('Review required');
   stage='native';
   counts[await syncCapture(pool,gateway,row.id,apply)]++;
  }catch{
   await pool.query("INSERT INTO sandbox_payment_events(payment_id,kind) VALUES($1,$2),($1,'medusa.recheck_review')",
    [row.id,stage==='provider'?'provider.verify_before_retry':'medusa.compare_receipt_before_retry']);
   counts.review++;
  }
 }
 return counts;
}

export function orderMode(env){
 return manualEnabled(env)&&env.ORDER_PAYMENT_SANDBOX_ENABLED==='true';
}
export function orderCents(order){
 if(!order||typeof order.id!=='string'||!/^order_[a-zA-Z0-9_-]+$/.test(order.id)||!Number.isSafeInteger(order.number)||
   order.status!=='pending'||order.payment!=='not_paid'||order.fulfillment!=='not_fulfilled'||
   order.currency!=='usd'||!/^\d{1,6}(\.\d{1,2})?$/.test(String(order.total)))throw Error('Ineligible order');
 const amount=Math.round(Number(order.total)*100);
 if(!Number.isSafeInteger(amount)||amount<50||amount>99999999)throw Error('Invalid total');
 return amount;
}
export async function bindOrder(pool,customerId,order,gateway){
 const amount=orderCents(order);
 if(!customerId||!gateway.methods.length)throw Error('Checkout unavailable');
 const c=await pool.connect();
 try{
  await c.query('BEGIN');
  await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[order.id]);
  if((await c.query('SELECT 1 FROM wearable_draft.manual_choices WHERE order_id=$1',[order.id])).rowCount)throw Error('Manual selection exists');
  const row=(await c.query(`INSERT INTO sandbox_payments(id,customer_id,amount,expires_at,medusa_order_id,order_number)
   VALUES($1,$2,$3,now()+interval '5 minutes',$4,$5)
   ON CONFLICT(medusa_order_id) WHERE medusa_order_id IS NOT NULL DO UPDATE
   SET expires_at=CASE WHEN sandbox_payments.provider IS NULL THEN excluded.expires_at ELSE sandbox_payments.expires_at END
   WHERE sandbox_payments.customer_id=excluded.customer_id AND sandbox_payments.amount=excluded.amount
    AND sandbox_payments.order_number=excluded.order_number
   RETURNING id,provider,state,expires_at`,[randomUUID(),customerId,amount,order.id,order.number])).rows[0];
  if(!row||!['quoted','pending'].includes(row.state)||row.expires_at<=Date.now()||
   row.provider&&!gateway.methods.includes(row.provider))throw Error('Payment requires review');
  await c.query('COMMIT');
  return {id:row.id,amount,methods:row.provider?[row.provider]:gateway.methods,display:gateway.display};
 }catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}
}

export async function syncCapture(pool,gateway,id,apply){
 const c=await pool.connect();
 try{
  await c.query('BEGIN');
  const row=(await c.query('SELECT * FROM sandbox_payments WHERE id=$1 FOR UPDATE',[id])).rows[0];
  if(!row?.medusa_order_id||!['authorized','canceled','paid','refunded'].includes(row.state)||row.refund_hold||row.currency!=='usd')
   throw Error('No eligible capture');
  const refund=row.refunded_minor>row.native_refunded;
  const phase=refund?'refund':row.state==='paid'?'capture':row.state==='authorized'?'authorization':'void';
  if((!refund&&row.synced_at)||(phase==='authorization'&&row.authorized_at)||(phase==='void'&&row.voided_at)){await c.query('COMMIT');return 'duplicate';}
  const observed=await gateway.inspect(row);
  if(observed.state!==row.state||(['capture','refund'].includes(phase)&&(!row.capture_id||observed.capture!==row.capture_id))||
    (observed.refunded!==undefined&&observed.refunded!==row.refunded_minor))throw Error('Capture mismatch');
  const native=await apply({phase,recoverCapture:refund&&!row.synced_at,previous:row.native_refunded,refunded:row.refunded_minor,orderId:row.medusa_order_id,number:Number(row.order_number),customerId:row.customer_id,
   currency:row.currency,amount:row.amount,marker:'sandbox_'+row.id});
  if(phase==='capture'&&native?.lines?.length)
   await c.query('UPDATE sandbox_payments SET captured_lines=$2 WHERE id=$1',[id,JSON.stringify(native.lines)]);
  if(refund)await c.query('INSERT INTO sandbox_credit_notes(id,payment_id,amount,cumulative) VALUES($1,$2,$3,$4)',
   [randomUUID(),id,row.refunded_minor-row.native_refunded,row.refunded_minor]);
  await c.query(`UPDATE sandbox_payments SET updated_at=now(),native_refunded=refunded_minor,
   synced_at=CASE WHEN $2 IN ('capture','refund') THEN coalesce(synced_at,now()) ELSE synced_at END,
   authorized_at=CASE WHEN $2='authorization' THEN now() ELSE authorized_at END,
   voided_at=CASE WHEN $2='void' THEN now() ELSE voided_at END WHERE id=$1`,[id,phase]);
  if(refund&&!row.synced_at)await c.query("INSERT INTO sandbox_payment_events(payment_id,kind) VALUES($1,'medusa.capture_recovered')",[id]);
  await c.query('INSERT INTO sandbox_payment_events(payment_id,kind) VALUES($1,$2)',[id,'medusa.'+phase+'_recorded']);
  await c.query('COMMIT');
  return 'synchronized';
 }catch(error){await c.query('ROLLBACK');throw error;}finally{c.release();}
}

// Explicit local operator action. Persist the choice before any provider write.
// An uncertain attempt may only be replayed with the same provider key.
export async function settleOrder(pool,gateway,id,action,apply){
 if(!['capture','void'].includes(action))throw Error('Unknown operation');
 const c=await pool.connect();
 let reserved=false;
 try{
  await c.query('BEGIN');
  const {rows:[row]}=await c.query('SELECT * FROM sandbox_payments WHERE id=$1 FOR UPDATE',[id]);
  if(!row?.medusa_order_id||row.provider!=='stripe'||!row.manual_capture||!row.authorized_at||
   row.refund_hold||row.refunded_minor||(row.command&&row.command!==action))throw Error('Authorization required');
  if(!row.command){
   if(row.state!=='authorized')throw Error('Authorization unavailable');
   await c.query('UPDATE sandbox_payments SET command=$2,command_at=now() WHERE id=$1',[id,action]);
   await c.query('INSERT INTO sandbox_payment_events(payment_id,kind) VALUES($1,$2)',[id,'operator.'+action+'_requested']);
  }
  await c.query('COMMIT');
  reserved=true;
  await c.query('BEGIN');
  const current=(await c.query('SELECT * FROM sandbox_payments WHERE id=$1 FOR UPDATE',[id])).rows[0];
  if(current.state==='authorized'&&(await gateway.inspect(current)).state==='authorized'){
   if(Date.now()-current.command_at.getTime()>1800000)throw Error('Review provider before retry');
   if(action==='capture')await apply({phase:'authorization',orderId:current.medusa_order_id,number:Number(current.order_number),
    customerId:current.customer_id,currency:current.currency,amount:current.amount,marker:'sandbox_'+id});
   await gateway.settle(current,action);
   await c.query('INSERT INTO sandbox_payment_events(payment_id,kind) VALUES($1,$2)',[id,'provider.'+action+'_submitted']);
  }
  await c.query('COMMIT');
 }catch(error){
  await c.query('ROLLBACK');
  if(reserved)await c.query('INSERT INTO sandbox_payment_events(payment_id,kind) VALUES($1,$2)',
   [id,'provider.'+action+'_uncertain']);
  throw error;
 }finally{c.release();}
 const {state}=await reconcile(pool,gateway,id);
 if(state==='authorized')return 'pending';
 const result=await syncCapture(pool,gateway,id,apply);
 if(state!==(action==='capture'?'paid':'canceled'))throw Error('Conflicting provider outcome');
 return result;
}
