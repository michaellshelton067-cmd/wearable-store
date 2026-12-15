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
   WHERE medusa_order_id IS NOT NULL AND synced_at IS NULL AND remote_id IS NOT NULL
    AND state IN ('pending','paid') AND refund_hold IS NULL AND refunded_minor=0
    AND (recheck_at IS NULL OR recheck_at<=now()) AND id<>ALL($1::uuid[])
   ORDER BY recheck_at NULLS FIRST,updated_at,id LIMIT 1 FOR UPDATE SKIP LOCKED
  ) UPDATE sandbox_payments p SET recheck_at=now()+interval '5 minutes'
   FROM candidate WHERE p.id=candidate.id RETURNING p.id,p.state`,[seen]);
  if(!row)break;
  seen.push(row.id);
  try{
   const state=row.state==='pending'?(await reconcile(pool,gateway,row.id)).state:row.state;
   if(state==='pending'){counts.pending++;continue;}
   if(state!=='paid')throw Error('Review required');
   counts[await syncCapture(pool,gateway,row.id,apply)]++;
  }catch{
   await pool.query("INSERT INTO sandbox_payment_events(payment_id,kind) VALUES($1,'medusa.recheck_review')",[row.id]);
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
  if(!row?.medusa_order_id||row.state!=='paid'||!row.capture_id||row.refund_hold||row.refunded_minor||row.currency!=='usd')
   throw Error('No eligible capture');
  if(row.synced_at){await c.query('COMMIT');return 'duplicate';}
  const observed=await gateway.inspect(row);
  if(observed.state!=='paid'||observed.capture!==row.capture_id)throw Error('Capture mismatch');
  await apply({orderId:row.medusa_order_id,number:Number(row.order_number),customerId:row.customer_id,
   currency:row.currency,amount:row.amount,marker:'sandbox_'+row.id});
  await c.query("UPDATE sandbox_payments SET synced_at=now(),updated_at=now() WHERE id=$1",[id]);
  await c.query("INSERT INTO sandbox_payment_events(payment_id,kind) VALUES($1,'medusa.capture_recorded')",[id]);
  await c.query('COMMIT');
  return 'synchronized';
 }catch(error){await c.query('ROLLBACK');throw error;}finally{c.release();}
}
