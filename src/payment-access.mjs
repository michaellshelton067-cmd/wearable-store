import {createHash,randomBytes} from 'node:crypto';
import {orderCents} from './order-payment.mjs';

function requireAccess(ok){if(!ok)throw Error('Payment access unavailable');}
function digest(token,row){
 return createHash('sha256').update(JSON.stringify([token,row.id,row.customer_id,row.medusa_order_id,
  row.order_number,row.amount,row.currency,row.provider,row.remote_id])).digest('hex');
}

// The fragment grants no access without the original authenticated customer.
// Redemption resumes one attempt, never a fresh provider transaction.
export async function paymentAccess(pool,gateway,customerId,order,action,token){
 requireAccess(customerId&&['create','issue','redeem','cancel'].includes(action));
 const amount=orderCents(order);
 const c=await pool.connect();
 let committed=false;
 try{
  await c.query('BEGIN');
  await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[order.id]);
  const {rows:[row]}=await c.query(`SELECT * FROM sandbox_payments WHERE medusa_order_id=$1
    AND customer_id=$2 AND order_number=$3 AND amount=$4 AND currency='usd' FOR UPDATE`,
   [order.id,customerId,order.number,amount]);
  requireAccess(row&&['quoted','pending'].includes(row.state)&&!row.capture_id&&!row.refund_hold&&!row.command);
  const event=kind=>c.query('INSERT INTO sandbox_payment_events(payment_id,kind) VALUES($1,$2)',[row.id,'access.'+kind]);
  let result={};
  if(action==='cancel'){
   await c.query('UPDATE sandbox_payments SET access_hash=null,access_until=null WHERE id=$1',[row.id]);
   if(row.access_hash)await event('revoked');
  }else{
   requireAccess(!(await c.query('SELECT 1 FROM wearable_draft.manual_choices WHERE order_id=$1',[order.id])).rowCount);
   if(action==='create')requireAccess(!row.provider&&row.state==='quoted');
   if(action==='redeem'&&!(typeof token==='string'&&/^[a-f0-9]{64}$/.test(token)&&row.access_hash===digest(token,row))){
    await event('rejected');
    await c.query('COMMIT');
    committed=true;
    throw Error('Payment access unavailable');
   }
   await gateway.assertCurrent?.(c);
   requireAccess(gateway.methods.length);
   if(row.provider){
    requireAccess(row.remote_id&&row.state==='pending'&&gateway.methods.includes(row.provider));
    const live=await gateway.inspect(row);
    requireAccess(live.state==='pending'&&['declined','incomplete','awaiting_approval'].includes(live.recovery));
   }else requireAccess(row.state==='quoted');
   if(action==='issue'||action==='create'){
    const secret=randomBytes(32).toString('hex');
    const saved=await c.query(`UPDATE sandbox_payments SET access_hash=$2,access_until=clock_timestamp()+interval '10 minutes'
     WHERE id=$1 RETURNING access_until`,[row.id,digest(secret,row)]);
    result={token:secret,until:saved.rows[0].access_until};
    await event(action==='create'?'payment_link_issued':'issued');
   }else{
    const consumed=await c.query(`UPDATE sandbox_payments SET access_hash=null,access_until=null,
     expires_at=clock_timestamp()+interval '5 minutes' WHERE id=$1 AND access_until>clock_timestamp()`,[row.id]);
    requireAccess(consumed.rowCount===1);
    result={id:row.id,amount,methods:row.provider?[row.provider]:gateway.methods,display:gateway.display};
    await event('redeemed');
   }
  }
  await c.query('COMMIT');
  return result;
 }catch(error){if(!committed)await c.query('ROLLBACK');throw error;}finally{c.release();}
}
