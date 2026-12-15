import {acceptDelivery,paymentsEnabled} from '../../../../../src/provider-payments.mjs';
import {sandboxGateway} from '../../../../../src/provider-gateway.mjs';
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
  await acceptDelivery(sandboxPool(),sandboxGateway(process.env),provider,request.headers,
   new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks)),process.env);
  return new Response(null,{status:204});
 }catch{return new Response(null,{status:400});}
}
