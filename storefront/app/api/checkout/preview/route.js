import {orderMode} from '../../../../../src/order-payment.mjs';
import {paymentsEnabled,saveQuote} from '../../../../../src/provider-payments.mjs';
import {checkoutGateway} from '../../../../../src/gateway-config.mjs';
import {quote} from '../../../../lib/catalog.mjs';
import {getPrivateCatalog,applyPrivatePrices} from '../../../../lib/private-catalog.mjs';
import {sandboxRates} from '../../../../lib/sandbox-rates.mjs';

const reply=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
export async function POST(request){
 let reference,destination,rates;
 try{
  const reader=request.body?.getReader();
  if(!reader)return reply({error:'Missing body'},400);
  const chunks=[];
  let size=0;
  while(true){
   const {value,done}=await reader.read();
   if(done)break;
   size+=value.byteLength;
   if(size>16384){await reader.cancel();return reply({error:'Request too large'},413);}
   chunks.push(Buffer.from(value));
  }
  const input=JSON.parse(Buffer.concat(chunks).toString('utf8'));
  destination=input.destination;
  rates=input.requestSandboxRates===true;
  if(destination?.country!=='US'||typeof destination.state!=='string'||!/^[A-Z]{2}$/.test(destination.state)||
    typeof destination.postalCode!=='string'||!/^\d{5}(-\d{4})?$/.test(destination.postalCode))
   return reply({error:'Invalid destination'},400);
  reference=quote(input.items);
 }catch{return reply({error:'Invalid draft checkout'},400);}
 try{
  if(rates){
   if(process.env.CHECKOUT_SANDBOX_ENABLED!=='true')return reply({error:'Sandbox disabled'},503);
   const {sandboxQuoteAccess}=await import('../../../../lib/customer-account.mjs');
   const status=await sandboxQuoteAccess(request);
   if(status!==200)return reply({error:'Sandbox quote unavailable'},status);
  }
  const cart=applyPrivatePrices(reference,await getPrivateCatalog());
  const shipping=rates?await sandboxRates(cart,destination):{shipping_options:[]};
  if(rates&&paymentsEnabled(process.env)&&!orderMode(process.env)){
   const {sandboxPool,paymentCustomer}=await import('../../../../lib/customer-account.mjs');
   const {gateway:{methods,display}}=await checkoutGateway(sandboxPool());
   if(methods.length){

    const {customerId}=await paymentCustomer(request);
    shipping.payment={...await saveQuote(sandboxPool(),customerId,shipping,methods),display};
   }
  }
  return reply({...cart,...shipping,pricing_verified:false,payment_available:false,order_confirmed:false});
 }catch{return reply({error:'Checkout quote unavailable'},503);}
}
