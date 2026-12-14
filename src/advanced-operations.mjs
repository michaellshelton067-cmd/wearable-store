import {createHash} from 'node:crypto';
import {catalog} from './commerce.mjs';
import {merchantReview} from './operations-report.mjs';
import {projectDraftCatalog} from './catalog-projection.mjs';
import {products} from './catalog-intelligence.mjs';
const int=(n,max=Number.MAX_SAFE_INTEGER)=>Number.isSafeInteger(n)&&n>=0&&n<=max;
const csvCell=v=>'"'+String(v??'').replace(/^[\s]*[=+\-@\t\r]/,m=>"'"+m).replaceAll('"','""')+'"';
export function merchantReviewCsv(rows){
 const review=merchantReview(rows);
 return [['sku','finish','size','draft_path','missing_fields','publication_eligible','review_only'],...review.items.map(r=>[r.sku,r.finish,r.size,r.path,r.missing.join('; '),'false','true'])].map(r=>r.map(csvCell).join(',')).join('\r\n')+'\r\n';
}
export function inventoryAlerts(rows,threshold=3){
 projectDraftCatalog(rows);
 if(!int(threshold,100000))throw Error('Invalid inventory threshold');
 const items=rows.map(r=>({sku:r.sku,finish:r.finish,size:r.size,quantity:int(r.stock_quantity)?r.stock_quantity:null,status:!int(r.stock_quantity)?'unknown':r.stock_quantity===0?'out_of_stock':r.stock_quantity<=threshold?'low_stock':'entered_stock',verified:false}));
 return {threshold,total:items.length,unknown:items.filter(r=>r.status==='unknown').length,out_of_stock:items.filter(r=>r.status==='out_of_stock').length,low_stock:items.filter(r=>r.status==='low_stock').length,inventory_verified:false,items};
}
const channels=['google-search','google-shopping','meta','email','organic'];
export function campaignDraft(input){
 if(!input||typeof input!=='object'||Array.isArray(input))throw Error('Invalid campaign');
 const {name,channel,productId,daily_budget_cents,objective}=input;
 if(typeof name!=='string'||!name.trim()||name.length>80||!channels.includes(channel)||!products.some(p=>p.id===productId)||!int(daily_budget_cents,100000000)||daily_budget_cents===0||!['traffic','awareness','sales'].includes(objective))throw Error('Invalid campaign fields');
 const slug=name.trim().toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
 if(!slug)throw Error('Invalid campaign name');
 const medium=channel==='email'?'email':channel==='organic'?'organic':channel==='meta'?'paid-social':'cpc';
 const utm=new URLSearchParams({utm_source:channel,utm_medium:medium,utm_campaign:slug});
 return {name:name.trim(),channel,productId,objective,daily_budget_cents,monthly_budget_estimate_cents:daily_budget_cents*30,landing_path:'/oura-ring-5/'+productId+'?'+utm,mode:'draft',launch_enabled:false,external_sync:false,blockers:['verify landing page and offer','confirm seller and media rights','verify tracking consent and conversion events','approve budget before launch']};
}
const catalogFields=['sku','finish','size','reference_price_cents','gtin','stock_quantity','retail_price_cents','supplier_cost_cents','source_note','revision','updated_at'];
const editorialFields=['page_id','title','description','keyword','review_note','revision','updated_at'];
const pick=(o,keys)=>Object.fromEntries(keys.map(k=>[k,o[k]??null]));
function normalized(rows,pages){
 projectDraftCatalog(rows);
 if(!Array.isArray(pages)||pages.length!==products.length||new Set(pages.map(p=>p.page_id)).size!==products.length||pages.some(p=>!products.some(x=>x.id===p.page_id)||!int(p.revision)||['title','description','keyword','review_note'].some(k=>typeof p[k]!=='string')))throw Error('Invalid editorial snapshot');
 return {variants:rows.map(r=>pick(r,catalogFields)).sort((a,b)=>a.sku.localeCompare(b.sku)),editorial:pages.map(r=>pick(r,editorialFields)).sort((a,b)=>a.page_id.localeCompare(b.page_id))};
}
const digest=data=>createHash('sha256').update(JSON.stringify(data)).digest('hex');
export function createDraftSnapshot(rows,pages){
 const data=normalized(rows,pages);
 return {schema_version:1,scope:'catalog-and-editorial-only',created_at:new Date().toISOString(),sha256:digest(data),data,restore_enabled:false,excludes:['audit history','orders','CMS users','payment data','database credentials']};
}
export function verifyDraftSnapshot(snapshot){
 if(!snapshot||snapshot.schema_version!==1||snapshot.scope!=='catalog-and-editorial-only'||!snapshot.data||typeof snapshot.sha256!=='string'||digest(snapshot.data)!==snapshot.sha256)throw Error('Invalid snapshot checksum');
 const data=normalized(snapshot.data.variants,snapshot.data.editorial);
 if(digest(data)!==snapshot.sha256)throw Error('Invalid snapshot contents');
 return {status:'verified',variants:data.variants.length,editorial:data.editorial.length,restore_enabled:false};
}
async function readOrders(url){
 const {Client}=await import('pg');const c=new Client({connectionString:url,connectionTimeoutMillis:3500,statement_timeout:3000});
 try{await c.connect();return (await c.query('SELECT order_number,status,created_at,fulfillments,shipped,delivered FROM wearable_monitor.recent_orders ORDER BY created_at DESC NULLS LAST LIMIT 50')).rows;}finally{await c.end().catch(()=>{});}
}
export async function recentOrders({env=process.env,read=readOrders}={}){
 const value=env.MEDUSA_MONITOR_DATABASE_URL;if(!value)return {status:'not_connected',items:null,read_only:true};
 try{
 const u=new URL(value);
 if(!['postgres:','postgresql:'].includes(u.protocol)||!u.hostname.endsWith('.neon.tech')||u.username!=='medusa_monitor'||u.pathname!=='/wearable_medusa'||u.searchParams.get('sslmode')!=='verify-full'||[...u.searchParams.keys()].some(k=>!['sslmode','channel_binding'].includes(k)))throw Error('Invalid monitor URL');
 const rows=await read(u.toString());
 if(!Array.isArray(rows)||rows.length>50)throw Error('Invalid order results');
 const items=rows.map(r=>{
 const date=new Date(r.created_at);
 if(!int(r.order_number)||typeof r.status!=='string'||!['pending','completed','canceled','archived','requires_action','draft'].includes(r.status)||!r.created_at||!Number.isFinite(date.getTime())||!['fulfillments','shipped','delivered'].every(k=>int(r[k])))throw Error('Invalid order record');
 return {order_number:r.order_number,status:r.status,created_at:date.toISOString(),fulfillments:r.fulfillments,shipped:r.shipped,delivered:r.delivered};
 });
 return {status:'verified_database_records',items,read_only:true};
 }catch{return {status:'unavailable',items:null,read_only:true};}
}
