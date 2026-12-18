import {providerDatabaseStatus} from './provider-db-status.mjs';
import {catalog} from './commerce.mjs';
const knownSkus=new Set(catalog.map(v=>v.sku));
function baseURL(value){
 const url=new URL(value);
 if(url.protocol!=='http:'||!/^([a-z0-9-]+\.)+railway\.internal$/.test(url.hostname)||!url.port||url.username||url.password||url.pathname!=='/'||url.search||url.hash)throw Error('Invalid private provider URL');
 return url;
}
async function readJSON(url,headers,fetchImpl,timeout=3500){
 const r=await fetchImpl(url,{method:'GET',headers,redirect:'error',cache:'no-store',signal:AbortSignal.timeout(timeout)});
 if(!r.ok)throw Error('Provider unavailable');
 const reader=r.body?.getReader();if(!reader)throw Error('Invalid provider response');
 let size=0,parts=[];while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>262144){await reader.cancel();throw Error('Provider response too large');}parts.push(value);}
 return JSON.parse(Buffer.concat(parts).toString('utf8'));
}
export async function reconcileInventory(rows,{env=process.env,fetchImpl=fetch}={}){
 const token=env.MEDUSA_INTERNAL_READ_TOKEN;
 if(!token||token.length<32)throw Error('Inventory not connected');
 const url=new URL('/internal/inventory',baseURL(env.MEDUSA_INTERNAL_URL));
 const data=await readJSON(url,{Authorization:'Bearer '+token},fetchImpl);
 if(data?.status!=='ready'||!Array.isArray(data.items)||data.items.length>knownSkus.size)
  throw Error('Invalid inventory snapshot');
 const items=new Map();
 for(const item of data.items){
  if(!item||!knownSkus.has(item.sku)||items.has(item.sku)||
     !Number.isSafeInteger(item.locations)||item.locations<0||
     !Number.isSafeInteger(item.stocked)||item.stocked<0||
     !Number.isSafeInteger(item.reserved)||item.reserved<0||
     (!item.locations&&(item.stocked||item.reserved)))throw Error('Invalid inventory item');
  items.set(item.sku,item);
 }
 const drafts=new Map(rows.map(row=>[row.sku,row.stock_quantity]));
 if(rows.length!==knownSkus.size||drafts.size!==knownSkus.size)throw Error('Invalid draft inventory');
 const results=Array.from(knownSkus,sku=>{
  const draft=drafts.get(sku);
  if(draft!==null&&(!Number.isSafeInteger(draft)||draft<0))throw Error('Invalid draft stock');
  const item=items.get(sku);
  if(!item?.locations)return {sku,draft,status:item?'no_levels':'missing_item'};
  const {stocked,reserved,locations}=item;
  const available=stocked-reserved;
  const status=available<0?'over_reserved':draft===null?'unverified':draft===stocked?'matched':'mismatch';
  return {sku,draft,status,stocked,reserved,locations,available};
 });
 const matched=results.filter(row=>row.status==='matched').length;
 return {matched,reconciled:matched===knownSkus.size,rows:results};
}

async function medusa(env,fetchImpl){
 if(env.MEDUSA_INTERNAL_READ_TOKEN){
  try{
   if(env.MEDUSA_INTERNAL_READ_TOKEN.length<32)throw Error('Invalid token');
   const url=new URL('/internal/catalog',baseURL(env.MEDUSA_INTERNAL_URL));
   const d=await readJSON(url,{Authorization:'Bearer '+env.MEDUSA_INTERNAL_READ_TOKEN},fetchImpl);
   if(d.status!=='ready'||d.checkout_available!==false||d.expected_variants!==knownSkus.size||!['matched_variants','duplicate_variants','unexpected_variants','product_groups'].every(k=>Number.isSafeInteger(d[k])&&d[k]>=0)||d.matched_variants>knownSkus.size)throw Error('Invalid draft summary');
   return {name:'Medusa',status:'connected_read_only',runtime_verified:true,matched_variants:d.matched_variants,expected_variants:knownSkus.size,reconciled:d.matched_variants===knownSkus.size&&d.duplicate_variants===0&&d.unexpected_variants===0&&d.product_groups===6};
  }catch{return {name:'Medusa',status:'unavailable',runtime_verified:false};}
 }
 if(!env.MEDUSA_INTERNAL_URL&&!env.MEDUSA_PUBLISHABLE_KEY)return {name:'Medusa',status:'not_connected'};
 try{
  if(!env.MEDUSA_PUBLISHABLE_KEY)throw Error('Missing key');
  const url=new URL('/store/products',baseURL(env.MEDUSA_INTERNAL_URL));url.searchParams.set('limit','100');url.searchParams.set('fields','id,handle,*variants');
  const d=await readJSON(url,{'x-publishable-api-key':env.MEDUSA_PUBLISHABLE_KEY},fetchImpl);
  if(!Array.isArray(d.products)||!Number.isInteger(d.count)||d.count<d.products.length||d.products.some(p=>!Array.isArray(p.variants)))throw Error('Invalid product response');
  const skus=new Set(d.products.flatMap(p=>p.variants.map(v=>v.sku)).filter(s=>knownSkus.has(s)));
  return {name:'Medusa',status:'connected_read_only',matched_variants:skus.size,expected_variants:knownSkus.size,complete_scan:d.count===d.products.length};
 }catch{return {name:'Medusa',status:'unavailable'};}
}
export async function readPayloadEditorial({env=process.env,fetchImpl=fetch,timeout=3500}={}){
 if(!env.PAYLOAD_READER_KEY||!env.PAYLOAD_INTERNAL_URL)throw Error('CMS not connected');
 const url=new URL('/api/seo-pages',baseURL(env.PAYLOAD_INTERNAL_URL));url.searchParams.set('limit','100');url.searchParams.set('depth','0');
 const d=await readJSON(url,{Authorization:'readers API-Key '+env.PAYLOAD_READER_KEY},fetchImpl,timeout);
 if(!Array.isArray(d.docs)||!Number.isInteger(d.totalDocs)||d.totalDocs!==d.docs.length||d.docs.length>6)throw Error('Invalid CMS snapshot');
 const known=new Set(catalog.map(v=>v.id)),seen=new Set();
 return d.docs.map(r=>{
  if(!r||!known.has(r.pageId)||seen.has(r.pageId))throw Error('Invalid CMS page');
  seen.add(r.pageId);
  const result={pageId:r.pageId};
  for(const [k,max] of Object.entries({title:120,description:320,keyword:120,reviewNote:1000})){
   const v=r[k]??'';
   if(typeof v!=='string'||v.length>max||(['title','description'].includes(k)&&!v.trim()))throw Error('Invalid CMS field');
   result[k]=v;
  }
  return result;
 });
}
async function payload(env,fetchImpl){
 if(!env.PAYLOAD_INTERNAL_URL&&!env.PAYLOAD_READER_KEY)return {name:'Payload CMS',status:'not_connected'};
 try{const docs=await readPayloadEditorial({env,fetchImpl});return {name:'Payload CMS',status:'connected_read_only',runtime_verified:true,editorial_records:docs.length};}
 catch{return {name:'Payload CMS',status:'unavailable',runtime_verified:false};}
}
export async function providerStatus({env=process.env,fetchImpl=fetch,read}={}){
 const out=await Promise.all([medusa(env,fetchImpl),payload(env,fetchImpl)]);
 return Promise.all(out.map(async (v,i)=>v.status==='not_connected'?(await providerDatabaseStatus(i===0?'medusa':'payload',{env,read})??v):v));
}
