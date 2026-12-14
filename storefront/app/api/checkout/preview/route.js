import {quote} from '../../../../lib/catalog.mjs';
export async function POST(request){
 try{
  const raw=await request.text();
  if(Buffer.byteLength(raw)>16384)return Response.json({error:'Request too large'},{status:413});
  const {items,destination}=JSON.parse(raw);
  if(destination?.country!=='US'||typeof destination.state!=='string'||!/^[A-Z]{2}$/.test(destination.state)||typeof destination.postalCode!=='string'||!/^\d{5}(-\d{4})?$/.test(destination.postalCode))return Response.json({error:'Invalid destination'},{status:400});
  const result=quote(items);
  return Response.json({...result,pricing_verified:false,shipping_options:[],payment_available:false,order_confirmed:false},{headers:{'Cache-Control':'no-store'}});
 }catch{return Response.json({error:'Invalid draft checkout'},{status:400});}
}
