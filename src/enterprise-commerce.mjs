import {createHash} from 'node:crypto';
import {catalog} from './commerce.mjs';
import {supplierObservation} from './commerce-intelligence.mjs';
const ref=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,64}$/.test(v);
const integer=(v,max=1e9)=>Number.isSafeInteger(v)&&v>=0&&v<=max;
const skus=new Set(catalog.map(v=>v.sku));
export function procurementPlan(input){
 const {sku,on_hand,target_units,inbound_units,supplier_units,unit_cost_cents,budget_cents}=input||{};
 if(!skus.has(sku)||![on_hand,target_units,inbound_units,supplier_units,unit_cost_cents,budget_cents].every(v=>integer(v))||unit_cost_cents===0)throw Error('Invalid procurement input');
 const shortage=Math.max(0,target_units-on_hand-inbound_units);
 const units=Math.min(shortage,supplier_units,Math.floor(budget_cents/unit_cost_cents));
 return {sku,shortage_units:shortage,proposed_units:units,estimated_cost_cents:units*unit_cost_cents,remaining_shortage:shortage-units,mode:'draft',submit_enabled:false,inventory_verified:false};
}
export function reconcileSettlement(input){
 const {expected,settled}=input||{};
 if(!Array.isArray(expected)||!Array.isArray(settled)||expected.length>1000||settled.length>1000)throw Error('Invalid reconciliation input');
 function index(rows,keys){const m=new Map();for(const r of rows){if(!r||!ref(r.reference)||m.has(r.reference)||keys.some(k=>!integer(r[k])))throw Error('Invalid settlement row');m.set(r.reference,r);}return m;}
 const e=index(expected,['gross_cents','refund_cents','fee_cents']),s=index(settled,['net_cents']);
 const rows=[...new Set([...e.keys(),...s.keys()])].sort().map(reference=>{const a=e.get(reference),b=s.get(reference);const net=a?a.gross_cents-a.refund_cents-a.fee_cents:null;
 return {reference,expected_net_cents:net,settled_net_cents:b?.net_cents??null,difference_cents:a&&b?b.net_cents-net:null,status:!a?'unexpected':!b?'missing':b.net_cents===net?'matched':'mismatch'};});
 return {mode:'manual-input-review',currency:'USD',rows,matched:rows.filter(r=>r.status==='matched').length,exceptions:rows.filter(r=>r.status!=='matched').length,provider_verified:false,ledger_write_enabled:false};
}
export function profitReport(input){
 const {gross_cents,refund_cents,cost_cents,shipping_cents,fees_cents,marketing_cents}=input||{};
 if(![gross_cents,refund_cents,cost_cents,shipping_cents,fees_cents,marketing_cents].every(v=>integer(v))||refund_cents>gross_cents)throw Error('Invalid profitability input');
 const revenue=gross_cents-refund_cents,profit=revenue-cost_cents-shipping_cents-fees_cents-marketing_cents;
 return {currency:'USD',net_revenue_cents:revenue,contribution_cents:profit,contribution_margin_percent:revenue?profit/revenue*100:null,mode:'manual-input-review',actuals_verified:false};
}
export function funnelReport(input){
 const {visits,product_views,cart_adds,checkout_starts,orders}=input||{};
 const counts=[visits,product_views,cart_adds,checkout_starts,orders];
 if(counts.some((v,i)=>!integer(v)||i>0&&v>counts[i-1]))throw Error('Invalid funnel counts');
 const names=['visits','product_views','cart_adds','checkout_starts','orders'];
 const steps=names.map((name,i)=>({name,count:counts[i],conversion_from_previous:i&&counts[i-1]?counts[i]/counts[i-1]:null}));
 return {mode:'manual-input-review',steps,conversion_rate:visits?orders/visits:null,tracking_verified:false};
}
export function experimentAssignment(input){
 const {experiment,anonymous_reference}=input||{};
 if(!ref(experiment)||!ref(anonymous_reference))throw Error('Invalid experiment assignment');
 const bucket=createHash('sha256').update(experiment+':'+anonymous_reference).digest().readUInt32BE(0)%10000;
 return {experiment,variant:bucket<5000?'control':'variant',mode:'private-test',traffic_routing_enabled:false};
}
export function experimentReport(input){
 const {control_visits,control_conversions,variant_visits,variant_conversions}=input||{};
 if(![control_visits,control_conversions,variant_visits,variant_conversions].every(v=>integer(v))||control_conversions>control_visits||variant_conversions>variant_visits)throw Error('Invalid experiment metrics');
 const a=control_visits?control_conversions/control_visits:null,b=variant_visits?variant_conversions/variant_visits:null;
 return {mode:'manual-input-review',control_rate:a,variant_rate:b,absolute_difference:a===null||b===null?null:b-a,relative_lift:a>0&&b!==null?(b-a)/a:null,winner:null,automatic_rollout:false};
}
export function supportDraft(input){
 const {reference,category,summary}=input||{};
 if(!ref(reference)||!['order','shipping','returns','product','other'].includes(category)||typeof summary!=='string'||!summary.trim()||summary.length>1000)throw Error('Invalid support case');
 return {reference,category,summary:summary.trim(),state:'open',send_enabled:false,refund_enabled:false};
}
export function assistantReview(metrics){
 const m=metrics||{};if(!integer(m.variants,10000)||!integer(m.price_records,10000)||m.price_records>m.variants||!integer(m.editorial_records,10000)||!integer(m.editorial_complete,10000)||m.editorial_complete>m.editorial_records)throw Error('Invalid commerce metrics');
 const recommendations=[];if(m.price_records<m.variants)recommendations.push('Review missing retail pricing evidence');if(m.editorial_complete<m.editorial_records)recommendations.push('Complete editorial review');recommendations.push('Verify inventory, seller rights and provider readiness before launch');
 return {mode:'rules-based-assistant',recommendations,ai_generated:false,external_actions:false};
}
export function integrationRegistry(env=process.env){
 return [{name:'Stripe sandbox',flag:'PAYMENT_SANDBOX_ENABLED',configured:!!env.STRIPE_TEST_SECRET_KEY},{name:'Resend sandbox',flag:'EMAIL_SANDBOX_ENABLED',configured:!!env.RESEND_TEST_API_KEY},{name:'AI content',flag:'AI_CONTENT_ENABLED',configured:!!(env.OPENAI_API_KEY&&env.AI_CONTENT_MODEL)},{name:'Supplier feed',flag:'SUPPLIER_FEED_ENABLED',configured:!!(env.SUPPLIER_FEED_URL&&env.SUPPLIER_FEED_TOKEN)},{name:'Redis',flag:'AGGREGATE_CACHE_ENABLED',configured:!!env.REDIS_URL}].map(x=>({name:x.name,enabled:env[x.flag]==='true',configured:x.configured,connected_verified:false}));
}
export async function readSupplierFeed({env=process.env,fetchImpl=fetch}={}){
 if(env.SUPPLIER_FEED_ENABLED!=='true'||!env.SUPPLIER_FEED_URL||!env.SUPPLIER_FEED_TOKEN||!ref(env.SUPPLIER_FEED_REFERENCE))throw Error('Invalid supplier feed configuration');
 const u=new URL(env.SUPPLIER_FEED_URL);
 if(u.protocol!=='https:'||u.username||u.password||u.port||u.search||u.hash||!u.hostname.endsWith('.'+env.SUPPLIER_FEED_ALLOWED_DOMAIN)&&u.hostname!==env.SUPPLIER_FEED_ALLOWED_DOMAIN||!/^([a-z0-9-]+\.)+[a-z]{2,}$/i.test(env.SUPPLIER_FEED_ALLOWED_DOMAIN||''))throw Error('Invalid supplier feed URL');
 const r=await fetchImpl(u.toString(),{headers:{Authorization:'Bearer '+env.SUPPLIER_FEED_TOKEN,Accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(10000)});
 if(!r.ok)throw Error('Supplier feed unavailable');
 const reader=r.body?.getReader();if(!reader)throw Error('Invalid supplier feed response');const chunks=[];let bytes=0;try{for(;;){const {done,value}=await reader.read();if(done)break;bytes+=value.length;if(bytes>262144)throw Error('Invalid supplier feed size');chunks.push(Buffer.from(value));}}finally{await reader.cancel().catch(()=>{});}
 const rows=JSON.parse(Buffer.concat(chunks).toString());if(!Array.isArray(rows)||rows.length>48)throw Error('Invalid supplier feed records');
 const observations=rows.map(x=>supplierObservation({...x,supplier_reference:env.SUPPLIER_FEED_REFERENCE}));if(new Set(observations.map(x=>x.sku)).size!==observations.length)throw Error('Invalid duplicate supplier SKU');
 return {mode:'read-only-preview',observations,writeback_enabled:false};
}
