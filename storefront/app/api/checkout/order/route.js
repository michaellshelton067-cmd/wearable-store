import {orderMode,bindOrder} from '../../../../../src/order-payment.mjs';
import {checkoutGateway} from '../../../../../src/gateway-config.mjs';

export async function POST(request){
 const headers={'Cache-Control':'no-store'};
 if(!orderMode(process.env))return new Response(null,{status:503,headers});
 try{
  const {sandboxPool,paymentCustomer,ownedOrder}=await import('../../../../lib/customer-account.mjs');
  const {customerId}=await paymentCustomer(request);
  const number=Number(new URL(request.url).searchParams.get('order'));
  const order=await ownedOrder(customerId,number);
  const pool=sandboxPool(),{gateway}=await checkoutGateway(pool);
  return Response.json(await bindOrder(pool,customerId,order,gateway),{headers});
 }catch{return Response.json({error:'Order checkout unavailable'},{status:403,headers});}
}
