import pg from 'pg';
import {checkoutGateway} from '../src/gateway-config.mjs';
import {orderMode,syncCapture,recheckOrders} from '../src/order-payment.mjs';

export async function runCaptureSync(id,apply){
 const env=process.env;
 const url=new URL(env.CUSTOMER_DATABASE_URL);
 if(!orderMode(env)||env.CI!=='true'||env.STACK_CI_TEST!=='true'||env.RAILWAY_ENVIRONMENT_ID||
  url.hostname!=='127.0.0.1'||url.username!=='ci'||url.pathname!=='/wearable_catalog'||url.search)throw Error('Private disposable order required');
 const pool=new pg.Pool({connectionString:url.href,max:2,connectionTimeoutMillis:5000});
 try{
  const {gateway}=await checkoutGateway(pool);
  if(id===undefined && env.SANDBOX_RECHECK_ORDERS==='true')return await recheckOrders(pool,gateway,apply);
  return await syncCapture(pool,gateway,id,apply);
 }finally{await pool.end();}
}
