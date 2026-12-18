import {reconcile} from '../src/provider-payments.mjs';
import {staffGuard} from '../src/payment-staff.mjs';
import {transaction} from '../src/postgres-drafts.mjs';
import {syncManualReceipt} from '../src/manual-receipts.mjs';
import pg from 'pg';
import {checkoutGateway} from '../src/gateway-config.mjs';
import {orderMode,syncCapture,recheckOrders,settleOrder} from '../src/order-payment.mjs';

export async function runCaptureSync(id,apply){
 const env=process.env;
 const url=new URL(env.CUSTOMER_DATABASE_URL);
 if(!orderMode(env)||env.CI!=='true'||env.STACK_CI_TEST!=='true'||env.RAILWAY_ENVIRONMENT_ID||
  url.hostname!=='127.0.0.1'||url.username!=='ci'||url.pathname!=='/wearable_catalog'||url.search)throw Error('Private disposable order required');
 const pool=new pg.Pool({connectionString:url.href,max:2,connectionTimeoutMillis:5000});
 try{
  if(env.SANDBOX_MANUAL_RECEIPT==='true'){
   if(!id||env.SANDBOX_AUTH_ACTION||env.SANDBOX_RECHECK_ORDERS==='true'||!env.PAYMENT_STAFF)throw Error('Single verified manual receipt required');
   return await staffGuard(pool,env)({'x-payment-staff':env.PAYMENT_OPERATOR_TOKEN,'x-payment-proof':env.PAYMENT_OPERATOR_PROOF},
    '127.0.0.1','capture',id,()=>syncManualReceipt(pool,transaction,id,apply));
  }
  const {gateway}=await checkoutGateway(pool);
  if(env.SANDBOX_AUTH_ACTION){
   if(!id||env.SANDBOX_RECHECK_ORDERS==='true')throw Error('Single payment required');
   return await staffGuard(pool,env)({'x-payment-staff':env.PAYMENT_OPERATOR_TOKEN,'x-payment-proof':env.PAYMENT_OPERATOR_PROOF},
    '127.0.0.1',env.SANDBOX_AUTH_ACTION,id,()=>settleOrder(pool,gateway,id,env.SANDBOX_AUTH_ACTION,apply));
  }
  if(id===undefined && env.SANDBOX_RECHECK_ORDERS==='true')return await recheckOrders(pool,gateway,apply);
  const {state}=await reconcile(pool,gateway,id);
  if(state==='pending')return 'pending';
  return await syncCapture(pool,gateway,id,apply);
 }catch{
  if(id)await pool.query(`INSERT INTO sandbox_payment_events(payment_id,kind)
   SELECT id,'medusa.verify_provider_and_order' FROM sandbox_payments
   WHERE id=$1 AND medusa_order_id IS NOT NULL`,[id]).catch(()=>{});
  throw Error('Reconciliation incomplete. Check the payment timeline and compare provider and Medusa records before retrying.');
 }finally{await pool.end();}
}
