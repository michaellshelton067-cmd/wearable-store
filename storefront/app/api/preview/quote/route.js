import {quote} from '../../../../lib/catalog.mjs';
import {getPrivateCatalog,applyPrivatePrices} from '../../../../lib/private-catalog.mjs';
export const dynamic='force-dynamic';
const headers={'Cache-Control':'no-store'};
export async function POST(request){
 let reference;
 try{
 const reader=request.body?.getReader();if(!reader)return Response.json({error:'Missing body'},{status:400,headers});
 let length=0;const parts=[];while(true){const {done,value}=await reader.read();if(done)break;length+=value.byteLength;if(length>8192){await reader.cancel();return Response.json({error:'Request too large'},{status:413,headers});}parts.push(value);}
 const input=JSON.parse(Buffer.concat(parts).toString('utf8'));reference=quote(input?.items);
 }catch{return Response.json({error:'Invalid draft cart'},{status:400,headers});}
 try{return Response.json(applyPrivatePrices(reference,await getPrivateCatalog()),{headers});}
 catch{return Response.json({error:'Private catalog unavailable; no quote issued'},{status:503,headers});}
}
