import {verifyStripeSandboxEvent} from './stripe-webhook-verification.mjs';
export async function processSandboxCheckoutEvent(pool,input){
 if(process.env.CI!=='true'||process.env.SANDBOX_PAYMENT_TEST!=='true'||process.env.RAILWAY_ENVIRONMENT_ID)throw Error('Disposable sandbox only');
 const event=verifyStripeSandboxEvent(input);
 if(event.type!=='payment_intent.succeeded')return {ignored:true};
 const intent=event.data?.object;
 if(intent?.livemode!==false||intent.status!=='succeeded'||intent.currency!=='usd'||typeof intent.id!=='string'||!Number.isSafeInteger(intent.amount_received)||intent.amount_received<=0)throw Error('Invalid payment confirmation');
 const client=await pool.connect();
 try{
  await client.query('BEGIN');
  const inserted=await client.query('INSERT INTO sandbox_webhook_inbox(event_id,event_type) VALUES($1,$2) ON CONFLICT DO NOTHING RETURNING event_id',[event.id,event.type]);
  if(!inserted.rowCount){await client.query('COMMIT');return {duplicate:true};}
  const order=(await client.query('SELECT order_id,amount_cents,status FROM sandbox_checkout_orders WHERE payment_intent_id=$1 FOR UPDATE',[intent.id])).rows[0];
  if(!order||Number(order.amount_cents)!==intent.amount_received)throw Error('Payment does not match order');
  await client.query("UPDATE sandbox_checkout_orders SET status='paid',paid_at=COALESCE(paid_at,now()) WHERE order_id=$1",[order.order_id]);
  await client.query('COMMIT');return {orderId:order.order_id,status:'paid'};
 }catch(error){await client.query('ROLLBACK');throw error;}finally{client.release();}
}
