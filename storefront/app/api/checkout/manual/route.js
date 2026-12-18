import {manualEnabled} from '../../../../../src/manual-methods.mjs';

export async function POST(request){
 const headers={'Cache-Control':'no-store'};
 if(!manualEnabled(process.env))return new Response(null,{status:503,headers});
 try{
  const {manualOrderChoice}=await import('../../../../lib/customer-account.mjs');
  const params=new URL(request.url).searchParams;
  const result=await manualOrderChoice(request,Number(params.get('order')),params.get('method'),Number(params.get('revision')));
  return Response.json(result,{headers});
 }catch{return Response.json({error:'Order or payment method unavailable'},{status:403,headers});}
}
