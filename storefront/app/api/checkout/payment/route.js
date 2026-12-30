import {orderMode,orderCents} from '../../../../../src/order-payment.mjs';
import {beginPayment,paymentsEnabled} from '../../../../../src/provider-payments.mjs';
import {checkoutGateway} from '../../../../../src/gateway-config.mjs';
const reply=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
export async function POST(request){
 if(!paymentsEnabled(process.env))return reply({error:'Disabled'},503);
 try{
  const {paymentCustomer,sandboxPool,ownedOrder}=await import('../../../../lib/customer-account.mjs');
  const {customerId,origin}=await paymentCustomer(request);
  const {id,provider,action}=Object.fromEntries(new URL(request.url).searchParams);
  if(!/^[a-f0-9-]{36}$/.test(id)||!['start','capture','status'].includes(action))return reply({error:'Invalid request'},400);
  const {gateway}=await checkoutGateway(sandboxPool());
  const pool=sandboxPool();
  if(action==='start'){
   const order=(await pool.query('SELECT medusa_order_id,order_number,amount FROM sandbox_payments WHERE id=$1 AND customer_id=$2',[id,customerId])).rows[0];
   if(!order||!!order.medusa_order_id!==orderMode(process.env))throw Error('Checkout mode mismatch');
   if(order.medusa_order_id){
    const fresh=await ownedOrder(customerId,Number(order.order_number));
    if(fresh.id!==order.medusa_order_id||orderCents(fresh)!==order.amount)throw Error('Order changed');
   }
  }
  if(action==='start')return reply(await beginPayment(pool,gateway,{id,provider,customerId,origin}));
  // Customer polling is read-only: it may inspect the provider but never persist
  // a payment state. Only the verified webhook delivery processor may do that.
  const row=(await pool.query('SELECT * FROM sandbox_payments WHERE id=$1 AND customer_id=$2',[id,customerId])).rows[0];
  if(!row||!row.remote_id)return reply({error:'Sandbox payment unavailable'},404);
  if(action==='capture'&&(row.provider!=='paypal'||row.state!=='pending'||row.expires_at<=new Date()))return reply({error:'Sandbox payment unavailable'},409);
  // PayPal capture may be requested by the customer, but its result is not
  // persisted here. The signed provider webhook remains the state authority.
  const remote=await gateway.inspect(row,action==='capture');
  return reply({state:row.state,provider_state:remote.state});
 }catch{return reply({error:'Sandbox payment unavailable'},403);}
}
