import pg from 'pg';
import {checkoutGateway} from '../src/gateway-config.mjs';
import {paymentsEnabled,refundPayment,reconcile} from '../src/provider-payments.mjs';
const [action,id]=process.argv.slice(2);
const url=new URL(process.env.CUSTOMER_DATABASE_URL);
if(!paymentsEnabled(process.env)||process.env.RAILWAY_ENVIRONMENT_ID||
 !['localhost','127.0.0.1'].includes(url.hostname)||url.search||
 !['/wearable_payments_ci','/wearable_catalog'].includes(url.pathname))throw Error('Local sandbox only');
const pool=new pg.Pool({connectionString:url.href,max:1,connectionTimeoutMillis:5000});
try{
 if(action==='list'){
  console.table((await pool.query('SELECT id,provider,amount,state,updated_at FROM sandbox_payments ORDER BY updated_at DESC LIMIT 50')).rows);
 }else{
  if(!['refund-full','reconcile'].includes(action)||!id)throw Error('Expected action and payment ID');
  if(action==='refund-full'&&process.env.PAYMENT_REFUND_STAFF)throw Error('Use the approval workflow');
  const run=action==='refund-full'?refundPayment:reconcile;
  console.log(await run(pool,(await checkoutGateway(pool)).gateway,id));
 }
}catch{console.error('Sandbox operation failed. Reconcile before retrying.');process.exitCode=1;}
finally{await pool.end();}
