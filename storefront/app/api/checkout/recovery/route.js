import {orderMode,bindOrder} from '../../../../../src/order-payment.mjs';
import {paymentAccess} from '../../../../../src/payment-access.mjs';
import {checkoutGateway} from '../../../../../src/gateway-config.mjs';

export async function POST(request){
 const headers={'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer'};
 if(!orderMode(process.env))return new Response(null,{status:503,headers});
 try{
  const {sandboxPool,paymentCustomer,ownedOrder}=await import('../../../../lib/customer-account.mjs');
  const {customerId}=await paymentCustomer(request,'payment-access');
  const params=new URL(request.url).searchParams;
  const action=params.get('action');
  const order=await ownedOrder(customerId,Number(params.get('order')));
  const token=action==='redeem'?request.headers.get('x-payment-access'):undefined;
  const pool=sandboxPool();
  const {gateway}=action==='cancel'?{}:await checkoutGateway(pool);
  if(action==='create')await bindOrder(pool,customerId,order,gateway);
  return Response.json(await paymentAccess(pool,gateway,customerId,order,action,token),{headers});
 }catch{return Response.json({error:'Payment access unavailable'},{status:403,headers});}
}
