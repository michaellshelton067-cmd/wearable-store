import {readProductProjection} from './private-product-client.mjs';
import {getPrivateCatalog} from './private-catalog.mjs';
import {quote} from './catalog.mjs';
import {applyPrivatePrices} from './private-catalog.mjs';
export function privateRuntime(env=process.env){
 const port=Number(env.PORT);
 if(!Number.isInteger(port)||port<1||port>65535)throw Error('Invalid private storefront port');
 if(env.RAILWAY_PUBLIC_DOMAIN||env.RAILWAY_TCP_PROXY_DOMAIN)throw Error('Public networking not allowed for private storefront');
 if(!/^([a-z0-9-]+\.)+railway\.internal$/.test(env.RAILWAY_PRIVATE_DOMAIN||''))throw Error('Private Railway hostname required');
 if(env.PRODUCT_CATALOG_URL!==undefined){
  const url=new URL(env.PRODUCT_CATALOG_URL);
  if(url.protocol!=='http:'||!/^([a-z0-9-]+\.)+railway\.internal$/.test(url.hostname)||!url.port||url.username||url.password||
     url.pathname!=='/'||url.search||url.hash)throw Error('Invalid private catalog endpoint');
  return {port,host:'::'};
 }
 if(!env.DRAFT_CATALOG_URL)throw Error('Private catalog configuration required');
 const url=new URL(env.DRAFT_CATALOG_URL);
 if(url.protocol!=='http:'||!/^([a-z0-9-]+\.)+railway\.internal$/.test(url.hostname)||url.username||url.password||url.pathname!=='/api/internal/catalog'||url.search||url.hash||!url.port)throw Error('Invalid private catalog endpoint');
 return {port,host:'::'};
}
export async function checkPrivateCatalog(options={}){
 const env=options.env||process.env;
 if(env.PRODUCT_CATALOG_URL!==undefined){
  const r=await readProductProjection('/collection',env,options.fetchImpl);
  if(!r.ok)throw Error('Product service unavailable');
  const data=await r.json();
  if(!Array.isArray(data.list)||data.list.length>20||data.page!==1||!Number.isSafeInteger(data.count)||data.count<1||
     data.list.some(p=>typeof p?.path!=='string'||!p.path.startsWith('/en/products/')||!Number.isSafeInteger(p.minAmount)||
       p.minAmount<0||!Number.isSafeInteger(p.maxAmount)||p.maxAmount<p.minAmount||!Number.isSafeInteger(p.available)||p.available<0))
    throw Error('Invalid released catalog');
  return {status:'ready',catalog:'released-products',checkout_available:false};
 }
 privateRuntime(env);
 const projection=await getPrivateCatalog(options);
 if(!projection)throw Error('Private catalog unavailable');
 const result=applyPrivatePrices(quote([{id:'gold',size:6,qty:1}]),projection);
 if(result.price_source!=='postgresql-draft'||result.checkout_available!==false||result.inventory_verified!==false)throw Error('Invalid private catalog mode');
 return {status:'ready',catalog:'postgresql-draft',variants:projection.size,checkout_available:false};
}
