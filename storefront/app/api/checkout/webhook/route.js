import {acceptDelivery,paymentsEnabled} from '../../../../../src/provider-payments.mjs';
import {checkoutGateway} from '../../../../../src/gateway-config.mjs';
export async function POST(request){
 if(!paymentsEnabled(process.env))return new Response(null,{status:503});
 try{
  const provider=new URL(request.url).searchParams.get('provider');
  const chunks=[];
  let size=0;
  for await(const part of request.body){
   size+=part.length;
   if(size>1048576)return new Response(null,{status:413});
   chunks.push(part);
  }
  const {sandboxPool}=await import('../../../../lib/customer-account.mjs');
  const {gateway,verification}=await checkoutGateway(sandboxPool());
  const outcome=await acceptDelivery(sandboxPool(),gateway,provider,request.headers,
   new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(Buffer.concat(chunks)),verification);
  if(outcome.retry)return new Response(null,{status:503,headers:{'Retry-After':'60'}});
  return new Response(null,{status:204});
 }catch{return new Response(null,{status:400});}
}
