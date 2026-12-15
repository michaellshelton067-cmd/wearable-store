import {randomUUID,createHash} from 'node:crypto';
import {verifyStripeSandboxEvent} from './stripe-webhook-verification.mjs';

export function paymentsEnabled(env){
 return env.PAYMENTS_SANDBOX_ENABLED==='true'&&env.CHECKOUT_SANDBOX_ENABLED==='true'&&
  env.CUSTOMER_AUTH_ENABLED==='true'&&!env.RAILWAY_PUBLIC_DOMAIN&&!env.RAILWAY_TCP_PROXY_DOMAIN;
}
function check(value){if(!value)throw Error('Sandbox payment unavailable');}

export async function saveQuote(pool,customerId,quote,methods){
 check(quote.sandbox===true&&Number.isSafeInteger(quote.total_cents)&&quote.total_cents>=50&&quote.total_cents<=99999999&&
  quote.expires_at>Date.now()&&quote.expires_at<=Date.now()+300000&&methods.length);
 const id=randomUUID();
 await pool.query('INSERT INTO sandbox_payments(id,customer_id,amount,expires_at) VALUES($1,$2,$3,$4)',
  [id,customerId,quote.total_cents,new Date(quote.expires_at)]);
 return {id,methods};
}

async function locked(pool,id,fn){
 const c=await pool.connect();
 try{
  await c.query('BEGIN');
  const row=(await c.query('SELECT * FROM sandbox_payments WHERE id=$1 FOR UPDATE',[id])).rows[0];
  check(row);
  const result=await fn(c,row);
  await c.query('COMMIT');
  return result;
 }catch(error){await c.query('ROLLBACK');throw error;}
 finally{c.release();}
}
async function record(c,row,state,delivery=null){
 await c.query('UPDATE sandbox_payments SET state=$2,updated_at=now() WHERE id=$1',[row.id,state]);
 await c.query('INSERT INTO sandbox_payment_events(payment_id,kind,delivery) VALUES($1,$2,$3)',[row.id,state,delivery]);
 return {state};
}

export async function beginPayment(pool,gateway,{id,customerId,provider,origin}){
 check(gateway.methods.includes(provider)&&customerId);
 // Commit the provider choice before I/O. A timeout must never allow a second provider.
 await locked(pool,id,async(c,row)=>{
  await gateway.assertCurrent?.(c);
  check(row.customer_id===customerId&&row.expires_at>Date.now()&&(!row.provider||row.provider===provider));
  if(!row.provider){
   if(row.access_hash){
    await c.query('UPDATE sandbox_payments SET access_hash=null,access_until=null WHERE id=$1',[id]);
    await c.query("INSERT INTO sandbox_payment_events(payment_id,kind) VALUES($1,'access.superseded')",[id]);
   }
   await c.query('UPDATE sandbox_payments SET provider=$2,manual_capture=$3 WHERE id=$1',[id,provider,!!(row.medusa_order_id&&provider==='stripe'&&gateway.manualCapture)]);
   await record(c,row,'pending');
  }
 });
 return locked(pool,id,async(c,row)=>{
  await gateway.assertCurrent?.(c);
  check(row.state==='pending'&&row.expires_at>Date.now());
  const {remote,...response}=await gateway.start(row,origin);
  await c.query('UPDATE sandbox_payments SET remote_id=$2 WHERE id=$1',[id,remote]);
  return {...response,express:gateway.display?.[provider]?.express};
 });
}

export function reconcile(pool,gateway,id,{customerId,capture=false,delivery}={}){
 return locked(pool,id,async(c,row)=>{
  check(row.remote_id&&(!customerId||row.customer_id===customerId));
  if(delivery&&(await c.query('SELECT 1 FROM sandbox_payment_events WHERE delivery=$1',[delivery])).rowCount)return {duplicate:true};
  check(!row.refund_hold);
  if(capture)check(customerId&&row.provider==='paypal'&&(row.state!=='pending'||row.expires_at>Date.now()));
  if(row.state==='refunding'&&row.refund_id){
   const refund=await gateway.refund(row);
   check(refund.id===row.refund_id);
   if(refund.done)return record(c,row,'refunded',delivery);
   return {state:row.state};
  }
  const remote=await gateway.inspect(row,capture&&row.state==='pending');
  if(row.medusa_order_id){
   const recovery=remote.state==='pending'?remote.recovery??'processing':null;
   if(recovery!==row.recovery_status||remote.expires){
    await c.query(`UPDATE sandbox_payments SET recovery_status=$2,
     authorization_expires_at=coalesce(to_timestamp($3),authorization_expires_at) WHERE id=$1`,[id,recovery,remote.expires??null]);
    if(recovery&&recovery!==row.recovery_status)
     await c.query('INSERT INTO sandbox_payment_events(payment_id,kind) VALUES($1,$2)',[id,'recovery.'+recovery]);
   }
   if(remote.state!=='pending'&&row.access_hash)
    await c.query('UPDATE sandbox_payments SET access_hash=null,access_until=null WHERE id=$1',[id]);
  }
  if(row.capture_id)check(remote.capture===row.capture_id);
  if(remote.capture&&!row.capture_id)await c.query('UPDATE sandbox_payments SET capture_id=$2 WHERE id=$1',[id,remote.capture]);
  if(row.state==='refunding'&&remote.state==='paid')return {state:row.state};
  check(row.state==='pending'||remote.state===row.state||
   (row.state==='authorized'&&['paid','canceled','refunded'].includes(remote.state))||
   (remote.state==='refunded'&&['paid','refunding'].includes(row.state)));
  const refunded=remote.state==='refunded'?row.amount:remote.refunded;
  if(row.medusa_order_id&&refunded!==undefined&&refunded!==row.refunded_minor){
   check(remote.capture&&Number.isSafeInteger(refunded)&&refunded>row.refunded_minor&&refunded<=row.amount);
   await c.query('UPDATE sandbox_payments SET refunded_minor=$2,updated_at=now() WHERE id=$1',[id,refunded]);
   await c.query("INSERT INTO sandbox_payment_events(payment_id,kind) VALUES($1,'provider.refund_verified')",[id]);
  }
  if(remote.state===row.state&&!delivery)return {state:row.state};
  return record(c,row,remote.state,delivery);
 });
}

// Operator only. Reserve the entire balance durably before calling either gateway.
export async function refundPayment(pool,gateway,id){
 await locked(pool,id,async(c,row)=>{
  check(!row.medusa_order_id&&!row.refund_hold&&!row.refunded_minor);
  check(['paid','refunding','refunded'].includes(row.state));
  if(row.state==='paid'){
   await c.query('UPDATE sandbox_payments SET refund_started=now() WHERE id=$1',[id]);
   await record(c,row,'refunding');
  }
 });
 return locked(pool,id,async(c,row)=>{
  if(row.state==='refunded')return {state:'refunded'};
  check(row.refund_id||Date.now()-row.refund_started.getTime()<3600000);
  const result=await gateway.refund(row);
  check(!row.refund_id||row.refund_id===result.id);
  await c.query('UPDATE sandbox_payments SET refund_id=$2 WHERE id=$1',[id,result.id]);
  return record(c,row,result.done?'refunded':'refunding');
 });
}

export async function acceptDelivery(pool,gateway,provider,headers,rawBody,env){
 let remote,event;
 if(provider==='stripe'){
  event=verifyStripeSandboxEvent({rawBody,signature:headers.get('stripe-signature'),secret:env.STRIPE_TEST_WEBHOOK_SECRET});
  const object=event.data?.object;
  if(event.type==='charge.refunded')remote=object?.payment_intent;
  else if(event.type.startsWith('payment_intent.'))remote=object?.id;
  else return {ignored:true};
  check(object?.livemode===false);
 }else{
  check(provider==='paypal');
  event=JSON.parse(rawBody);
  await gateway.verifyPayPal(headers,event);
  if(!event.event_type?.startsWith('PAYMENT.CAPTURE.'))return {ignored:true};
  remote=event.resource?.supplementary_data?.related_ids?.order_id;
  if(!remote&&event.event_type==='PAYMENT.CAPTURE.REFUNDED'){
   const link=event.resource?.links?.find(x=>x.rel==='up');
   const capture=link?.href?.match(/\/captures\/([A-Za-z0-9]+)$/)?.[1];
   if(capture)remote=(await pool.query("SELECT remote_id FROM sandbox_payments WHERE provider='paypal' AND capture_id=$1",[capture])).rows[0]?.remote_id;
  }
 }
 check(typeof remote==='string'&&typeof event.id==='string'&&event.id.length<=128);
 const row=(await pool.query('SELECT id FROM sandbox_payments WHERE provider=$1 AND remote_id=$2',[provider,remote])).rows[0];
 check(row);
 const key=provider+':'+event.id;
 const hash=createHash('sha256').update(rawBody).digest('hex');
 const {rows:[item]}=await pool.query(`INSERT INTO sandbox_provider_deliveries(payment_id,delivery,body_hash)
  VALUES($1,$2,$3) ON CONFLICT(delivery) DO UPDATE SET delivery=excluded.delivery
  WHERE sandbox_provider_deliveries.payment_id=excluded.payment_id AND sandbox_provider_deliveries.body_hash=excluded.body_hash
  RETURNING id`,[row.id,key,hash]);
 check(item);
 return processDelivery(pool,gateway,row.id,item.id);
}

// Only verified, payment-bound deliveries reach this queue. Retries read the
// provider's current state and cannot submit captures or initiate refunds.
export async function processDelivery(pool,gateway,id,sequence,editor=false){
 const claim=await locked(pool,id,async(c,row)=>{
  const item=(await c.query('SELECT *,retry_at>clock_timestamp() AS waiting FROM sandbox_provider_deliveries WHERE payment_id=$1 AND id=$2 FOR UPDATE',[id,sequence])).rows[0];
  check(item&&item.delivery.startsWith(row.provider+':'));
  if(item.status==='processed')return null;
  if(item.status==='processing'&&item.waiting)return {busy:true};
  if(!editor){
   if(item.status==='dead')return {dead:true};
   if(item.waiting)return {busy:true};
   if(item.attempts>=3){
    await c.query("UPDATE sandbox_provider_deliveries SET status='dead',updated_at=now() WHERE id=$1",[sequence]);
    await c.query("INSERT INTO sandbox_payment_events(payment_id,kind) VALUES($1,'webhook.dead')",[id]);
    return {dead:true};
   }
  }else{
   await c.query("INSERT INTO sandbox_payment_events(payment_id,kind) VALUES($1,'webhook.editor_replay_requested')",[id]);
  }
  await c.query(`UPDATE sandbox_provider_deliveries SET status='processing',attempts=attempts+1,
   retry_at=now()+interval '2 minutes',updated_at=now() WHERE id=$1`,[sequence]);
  return {delivery:item.delivery,attempt:item.attempts+1};
 });
 if(!claim)return {duplicate:true};
 if(claim.dead)return {dead:true};
 if(claim.busy)return {duplicate:true,retry:true};
 let result;
 try{
  result=await reconcile(pool,gateway,id,{delivery:claim.delivery});
 }catch{
  result=null;
 }
 const status=result?'processed':claim.attempt>=3?'dead':'retry';
 await locked(pool,id,async c=>{
  const saved=await c.query(`UPDATE sandbox_provider_deliveries SET status=$3,updated_at=now(),
   retry_at=now()+interval '30 seconds' * attempts WHERE id=$1 AND attempts=$2 AND status='processing'`,
   [sequence,claim.attempt,status]);
  if(saved.rowCount&&(editor||!result||claim.attempt>1))
   await c.query('INSERT INTO sandbox_payment_events(payment_id,kind) VALUES($1,$2)',
    [id,'webhook.'+(editor?'editor_replay_':'')+status]);
 });
 return result??{retry:status==='retry',dead:status==='dead'};
}
