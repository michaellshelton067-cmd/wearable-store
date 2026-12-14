import {variantCount} from '../../../lib/catalog.mjs';
import {checkPrivateCatalog} from '../../../lib/private-runtime.mjs';
export const dynamic='force-dynamic';
export async function GET(){
 const headers={'Cache-Control':'no-store'};
 if(process.env.PUBLIC_CATALOG_PREVIEW==='true'&&!process.env.DRAFT_CATALOG_URL)return Response.json({status:'ready',catalog:'bundled-reference',variants:variantCount,checkout_available:false},{headers});
 if(!process.env.DRAFT_CATALOG_URL)return Response.json({status:'reference-only'},{status:503,headers});
 try{return Response.json(await checkPrivateCatalog(),{headers});}
 catch{return Response.json({status:'unavailable'},{status:503,headers});}
}
