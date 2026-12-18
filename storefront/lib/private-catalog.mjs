import {products,variantCount} from './catalog.mjs';
const expected=new Map(products.flatMap(p=>p.sizes.map(s=>[p.id+':'+s,{price:p.price*100,sku:'OR5-'+p.id.toUpperCase()+'-'+s}])));
export function validateProjection(data){
 if(!data||data.schema_version!==1||data.mode!=='private-draft'||data.currency!=='USD'||data.checkout_available!==false||data.inventory_verified!==false||!Array.isArray(data.variants)||data.variants.length!==variantCount)throw Error('Invalid draft catalog');
 const result=new Map();
 for(const v of data.variants){
  const key=v.id+':'+v.size,known=expected.get(key);
  if(!known||result.has(key)||!Number.isInteger(v.size)||v.sku!==known.sku||v.reference_price_cents!==known.price||!(v.draft_price_cents===null||(Number.isSafeInteger(v.draft_price_cents)&&v.draft_price_cents>0&&v.draft_price_cents<=1000000000))||!Number.isSafeInteger(v.revision)||v.revision<0)throw Error('Invalid draft catalog');
  result.set(key,{draft_price_cents:v.draft_price_cents,revision:v.revision});
 }
 return result;
}
export async function getPrivateCatalog({env=process.env,fetchImpl=fetch}={}){
 if(env.PRODUCT_CATALOG_URL!==undefined||!env.DRAFT_CATALOG_URL)return null;
 const url=new URL(env.DRAFT_CATALOG_URL);
 if(url.protocol!=='http:'||!/^([a-z0-9-]+\.)+railway\.internal$/.test(url.hostname)||url.username||url.password||url.pathname!=='/api/internal/catalog'||url.search||url.hash||!url.port)throw Error('Invalid private catalog endpoint');
 const response=await fetchImpl(url,{cache:'no-store',redirect:'error',signal:AbortSignal.timeout(3000)});
 if(!response.ok)throw Error('Private catalog unavailable');
 const reader=response.body?.getReader();if(!reader)throw Error('Private catalog unavailable');
 let length=0;const parts=[];while(true){const {done,value}=await reader.read();if(done)break;length+=value.byteLength;if(length>65536){await reader.cancel();throw Error('Invalid draft catalog');}parts.push(value);}
 return validateProjection(JSON.parse(Buffer.concat(parts).toString('utf8')));
}
export function applyPrivatePrices(reference,projection){
 if(!projection)return {...reference,price_source:'bundled-reference',draft_subtotal_cents:null};
 const lines=reference.lines.map(line=>{
  const record=projection.get(line.id+':'+line.size);if(!record)throw Error('Private catalog incomplete');
  const price=record.draft_price_cents??line.reference_unit_cents;
  return {...line,draft_unit_cents:price,draft_total_cents:price*line.qty,price_basis:record.draft_price_cents===null?'reference':'entered-draft',revision:record.revision};
 });
 return {...reference,lines,price_source:'postgresql-draft',draft_subtotal_cents:lines.reduce((n,line)=>n+line.draft_total_cents,0)};
}

export async function previewPrices(product, options = {}) {
 const {env = process.env} = options;
 if (env.RAILWAY_PUBLIC_DOMAIN || env.RAILWAY_TCP_PROXY_DOMAIN) return {};
 try {
  const catalog = await getPrivateCatalog(options);
  if (!catalog) return {};
  const prices = {};
  for (const size of product.sizes) {
   const record = catalog.get(product.id + ':' + size);
   if (record.draft_price_cents !== null) prices[size] = record.draft_price_cents;
  }
  return prices;
 } catch {
  return {};
 }
}
