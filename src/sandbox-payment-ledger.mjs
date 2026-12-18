import {paymentOperationIdentity} from './payment-intent-identity.mjs';
import {refundableAmount} from './checkout-totals.mjs';
export async function executeSandboxPayment(pool,request){
 if(process.env.CI!=='true'||process.env.SANDBOX_PAYMENT_TEST!=='true'||process.env.RAILWAY_ENVIRONMENT_ID)throw Error('Disposable sandbox only');
 const {orderId,operation,amountCents}=request;
 if(!['capture','refund'].includes(operation))throw Error('Unsupported sandbox operation');
 const {idempotencyKey,requestFingerprint}=paymentOperationIdentity(request);
 const client=await pool.connect();
 try{
  await client.query('BEGIN');
  await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[idempotencyKey]);
  const prior=(await client.query('SELECT fingerprint,result FROM sandbox_payment_operations WHERE operation_key=$1',[idempotencyKey])).rows[0];
  if(prior){if(prior.fingerprint!==requestFingerprint)throw Error('Operation payload conflict');await client.query('COMMIT');return prior.result;}
  await client.query('INSERT INTO sandbox_payment_accounts(order_id) VALUES($1) ON CONFLICT DO NOTHING',[orderId]);
  const account=(await client.query('SELECT captured_cents,refunded_cents FROM sandbox_payment_accounts WHERE order_id=$1 FOR UPDATE',[orderId])).rows[0];
  let captured=Number(account.captured_cents),refunded=Number(account.refunded_cents);
  if(!Number.isSafeInteger(captured)||!Number.isSafeInteger(refunded))throw Error('Unsafe balance');
  if(operation==='capture'){if(captured!==0)throw Error('Order already captured');captured=amountCents;}
  else{refundableAmount({capturedCents:captured,refundedCents:refunded,requestedCents:amountCents});refunded+=amountCents;}
  const result={sandbox:true,operation,amountCents,capturedCents:captured,refundedCents:refunded};
  await client.query('UPDATE sandbox_payment_accounts SET captured_cents=$2,refunded_cents=$3 WHERE order_id=$1',[orderId,captured,refunded]);
  await client.query('INSERT INTO sandbox_payment_operations(operation_key,fingerprint,order_id,operation,amount_cents,result) VALUES($1,$2,$3,$4,$5,$6)',[idempotencyKey,requestFingerprint,orderId,operation,amountCents,JSON.stringify(result)]);
  await client.query('COMMIT');return result;
 }catch(error){await client.query('ROLLBACK');throw error;}finally{client.release();}
}

// The CI ledger records USD cents. Keep bigint amounts as strings throughout.
export async function sandboxReport(pool){
 const tables=await pool.query("SELECT to_regclass('public.sandbox_payment_operations') AS operations,to_regclass('public.sandbox_payment_accounts') AS accounts");
 const {operations,accounts}=tables.rows[0];
 if(!operations&&!accounts)return null;
 if(!operations||!accounts)throw Error('Incomplete sandbox ledger');
 const {rows}=await pool.query(`
  WITH totals AS (
   SELECT order_id,
    sum(CASE WHEN operation='capture' THEN amount_cents ELSE 0 END) captured,
    sum(CASE WHEN operation='refund' THEN amount_cents ELSE 0 END) refunded
   FROM public.sandbox_payment_operations GROUP BY order_id
  ), balances AS (
   SELECT a.order_id,a.captured_cents,a.refunded_cents,
    (a.captured_cents<>coalesce(t.captured,0) OR a.refunded_cents<>coalesce(t.refunded,0)) AS mismatch
   FROM public.sandbox_payment_accounts a LEFT JOIN totals t USING(order_id)
  ), recent AS (
   SELECT order_id,operation,amount_cents::text AS cents,created_at
   FROM public.sandbox_payment_operations ORDER BY created_at DESC,operation_key DESC LIMIT 50
  )
  SELECT count(*)::text AS orders,
   coalesce(sum(captured_cents-refunded_cents),0)::text AS net,
   count(*) FILTER (WHERE mismatch)::text AS discrepancies,
   ARRAY(SELECT order_id FROM balances WHERE mismatch ORDER BY order_id LIMIT 20) AS flagged,
   coalesce((SELECT json_agg(recent ORDER BY created_at DESC) FROM recent),'[]') AS recent
  FROM balances`);
 return rows[0];
}
