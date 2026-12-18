import {checkPrivateCatalog} from '../../../lib/private-runtime.mjs';
export const dynamic='force-dynamic';
export async function GET(){
 const headers={'Cache-Control':'no-store'};
 if(process.env.PRODUCT_CATALOG_URL===undefined&&!process.env.DRAFT_CATALOG_URL)return Response.json({status:'reference-only'},{status:503,headers});
 try{return Response.json(await checkPrivateCatalog(),{headers});}
 catch{return Response.json({status:'unavailable'},{status:503,headers});}
}
