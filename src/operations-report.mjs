import {catalog} from './commerce.mjs';
import {productPath,validGtin} from './catalog-intelligence.mjs';
import {projectDraftCatalog} from './catalog-projection.mjs';
const fields=['orders','pending','canceled','fulfillments','shipped','delivered','inventory_items','inventory_levels'];
const integer=v=>Number.isSafeInteger(v)&&v>=0;
export function merchantReview(rows){
 projectDraftCatalog(rows);
 const bySku=new Map(rows.map(r=>[r.sku,r]));
 const items=catalog.map(v=>{
  const r=bySku.get(v.sku),missing=[];
  if(!validGtin(r.gtin))missing.push('manufacturer_gtin');
  if(!integer(r.stock_quantity))missing.push('stock_quantity');
  if(!integer(r.retail_price_cents)||r.retail_price_cents===0)missing.push('retail_price');
  if(!integer(r.supplier_cost_cents))missing.push('supplier_cost');
  if(typeof r.source_note!=='string'||!r.source_note.trim())missing.push('source_evidence');
  return {sku:v.sku,finish:v.finish,size:v.size,path:productPath(v.id)+'?size='+v.size,missing,eligible:false};
 });
 return {mode:'review-only',external_sync:false,publication_enabled:false,eligible:0,total:items.length,fields_complete:items.filter(r=>!r.missing.length).length,global_blockers:['commercial rights and seller verification','verified inventory and pricing','shipping and returns','checkout and live landing pages','merchant account approval'],items};
}
export function operationsMetrics(rows,pages){
 projectDraftCatalog(rows);
 if(!Array.isArray(pages))throw Error('Invalid editorial records');
 const review=merchantReview(rows);
 const stock=rows.filter(r=>integer(r.stock_quantity)),price=rows.filter(r=>integer(r.retail_price_cents)&&r.retail_price_cents>0);
 const paired=price.filter(r=>integer(r.supplier_cost_cents));
 return {mode:'draft-data-only',variants:rows.length,stock_records:stock.length,price_records:price.length,margin_records:paired.length,entered_stock_units:stock.length?stock.reduce((a,r)=>a+r.stock_quantity,0):null,mean_entered_gross_margin_percent:paired.length?paired.reduce((a,r)=>a+100*(r.retail_price_cents-r.supplier_cost_cents)/r.retail_price_cents,0)/paired.length:null,editorial_records:pages.length,editorial_complete:pages.filter(r=>r.title&&r.description&&r.review_note).length,merchant_fields_complete:review.fields_complete,revenue:null,traffic:null,conversion_rate:null,checkout_enabled:false};
}
async function query(url){
 const {Client}=await import('pg');
 const c=new Client({connectionString:url,connectionTimeoutMillis:3500,statement_timeout:3000});
 try{await c.connect();return (await c.query('SELECT orders,pending,canceled,fulfillments,shipped,delivered,inventory_items,inventory_levels FROM wearable_monitor.orders_summary')).rows;}finally{await c.end().catch(()=>{});}
}
export async function orderSummary({env=process.env,read=query}={}){
 const value=env.MEDUSA_MONITOR_DATABASE_URL;
 if(!value)return {status:'not_connected',counts:null};
 try{
 const u=new URL(value);
 if(!['postgres:','postgresql:'].includes(u.protocol)||!u.hostname.endsWith('.neon.tech')||u.username!=='medusa_monitor'||u.pathname!=='/wearable_medusa'||u.searchParams.get('sslmode')!=='verify-full'||[...u.searchParams.keys()].some(k=>!['sslmode','channel_binding'].includes(k)))throw Error('Invalid monitor URL');
 const rows=await read(u.toString());
 if(!Array.isArray(rows)||rows.length!==1||fields.some(k=>!integer(rows[0][k])))throw Error('Invalid summary');
 return {status:'verified_database_counts',counts:Object.fromEntries(fields.map(k=>[k,rows[0][k]])),read_only:true};
 }catch{return {status:'unavailable',counts:null};}
}
