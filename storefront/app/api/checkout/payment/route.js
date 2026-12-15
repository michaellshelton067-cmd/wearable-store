import {beginPayment,reconcile,paymentsEnabled} from '../../../../../src/provider-payments.mjs';
import {checkoutGateway} from '../../../../../src/gateway-config.mjs';
const reply=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
export async function POST(request){
 if(!paymentsEnabled(process.env))return reply({error:'Disabled'},503);
 try{
  const {paymentCustomer,sandboxPool}=await import('../../../../lib/customer-account.mjs');
  const {customerId,origin}=await paymentCustomer(request);
  const {id,provider,action}=Object.fromEntries(new URL(request.url).searchParams);
  if(!/^[a-f0-9-]{36}$/.test(id)||!['start','capture','status'].includes(action))return reply({error:'Invalid request'},400);
  const {gateway}=await checkoutGateway(sandboxPool());
  const pool=sandboxPool();
  return reply(action==='start'?await beginPayment(pool,gateway,{id,provider,customerId,origin}):
   await reconcile(pool,gateway,id,{customerId,capture:action==='capture'}));
 }catch{return reply({error:'Sandbox payment unavailable'},403);}
}
