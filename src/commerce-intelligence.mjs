import {catalog} from './commerce.mjs';
import {products} from './catalog-intelligence.mjs';
import {buildSeoDrafts} from './seo-draft-package.mjs';
const integer=(v,max=1e9)=>Number.isSafeInteger(v)&&v>=0&&v<=max;
const reference=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,64}$/.test(v);
const known=new Set(catalog.map(x=>x.sku));
export function supplierObservation(input){
 const {supplier_reference,sku,quantity,unit_cost_cents,observed_at,evidence}=input||{};
 if(!reference(supplier_reference)||!known.has(sku)||!integer(quantity)||!integer(unit_cost_cents)||typeof observed_at!=='string'||!Number.isFinite(Date.parse(observed_at))||typeof evidence!=='string'||!evidence.trim()||evidence.length>500)throw Error('Invalid supplier observation');
 return {supplier_reference,sku,quantity,unit_cost_cents,observed_at:new Date(observed_at).toISOString(),evidence:evidence.trim()};
}
export function reconcileInventory(rows,{now=Date.now(),maxAgeHours=24}={}){
 if(!Array.isArray(rows)||rows.length>10000||!integer(maxAgeHours,720)||maxAgeHours===0)throw Error('Invalid inventory reconciliation');
 const seen=new Set(),bySku=new Map();
 for(const value of rows){const r=supplierObservation(value),key=r.supplier_reference+':'+r.sku;if(seen.has(key))throw Error('Invalid duplicate supplier SKU');seen.add(key);
 const age=now-Date.parse(r.observed_at);const x={...r,fresh:age>=0&&age<=maxAgeHours*3600000};if(!bySku.has(r.sku))bySku.set(r.sku,[]);bySku.get(r.sku).push(x);}
 const items=catalog.map(v=>{const sources=bySku.get(v.sku)||[],fresh=sources.filter(r=>r.fresh),available=fresh.filter(r=>r.quantity>0).sort((a,b)=>a.unit_cost_cents-b.unit_cost_cents||a.supplier_reference.localeCompare(b.supplier_reference));
 return {sku:v.sku,sources:sources.length,fresh_sources:fresh.length,reported_units:fresh.length?fresh.reduce((a,r)=>a+r.quantity,0):null,lowest_reported_cost_cents:available[0]?.unit_cost_cents??null,preferred_supplier:available[0]?.supplier_reference??null,inventory_verified:false};});
 return {mode:'supplier-reconciliation-draft',items,stale_observations:rows.length-[...bySku.values()].flat().filter(r=>r.fresh).length,writeback_enabled:false};
}
export function pricingRule(input){
 const {cost_cents,shipping_cents,fee_bps,target_margin_bps,minimum_cents,maximum_cents}=input||{};
 if(![cost_cents,shipping_cents,minimum_cents,maximum_cents].every(v=>integer(v))||!integer(fee_bps,9999)||!integer(target_margin_bps,9999)||fee_bps+target_margin_bps>=10000||maximum_cents<minimum_cents)throw Error('Invalid pricing rule');
 const required=Number((BigInt(cost_cents+shipping_cents)*10000n+BigInt(9999-fee_bps-target_margin_bps))/BigInt(10000-fee_bps-target_margin_bps));
 const proposed=Math.max(minimum_cents,required);
 return {mode:'preview',minimum_required_cents:required,proposed_cents:proposed<=maximum_cents?proposed:null,within_limits:proposed<=maximum_cents,publication_enabled:false};
}
export function segmentCustomers(records){
 if(!Array.isArray(records)||records.length>10000)throw Error('Invalid customer records');
 const counts={retail:0,business:0,unknown:0,consented:0,withdrawn:0};
 for(const r of records){const p=r.payload??r;if(!['retail','business','unknown'].includes(p.segment)||!['granted','withdrawn','unknown'].includes(p.consent))throw Error('Invalid customer segment');counts[p.segment]++;if(p.consent==='granted')counts.consented++;if(p.consent==='withdrawn')counts.withdrawn++;}
 return {counts,total:records.length,external_sync:false};
}
export function marketingRule(input){
 const {trigger,consent,converted,age_hours}=input||{};
 if(!['cart_reminder','post_purchase_review'].includes(trigger)||!['granted','unknown','withdrawn'].includes(consent)||typeof converted!=='boolean'||!integer(age_hours,720))throw Error('Invalid marketing rule');
 const reasons=[];if(consent!=='granted')reasons.push('consent_not_granted');if(trigger==='cart_reminder'&&(converted||age_hours<24||age_hours>168))reasons.push('cart_not_eligible');if(trigger==='post_purchase_review'&&(!converted||age_hours<168))reasons.push('purchase_not_eligible');
 return {mode:'review-only',eligible:reasons.length===0,reasons,send_enabled:false,schedule_enabled:false};
}
export function contentBrief(product_id){
 const p=products.find(x=>x.id===product_id);if(!p)throw Error('Invalid product');
 const seo=buildSeoDrafts().records.find(x=>x.pageId===product_id);
 return {product_id,verified_input:{catalog_label:p.name,reference_description:p.description,reference_sizes:p.sizes},draft:{title:seo.title,description:seo.description,keyword:seo.keyword,review_note:seo.reviewNote},mode:'template-assisted',ai_generated:false,publication_enabled:false};
}
export function seoAudit(pages){
 if(!Array.isArray(pages)||pages.length>100)throw Error('Invalid editorial data');
 return {mode:'local-review',items:pages.map(p=>{const issues=[];if(typeof p.title!=='string'||p.title.trim().length<20||p.title.length>65)issues.push('review_title_length');if(typeof p.description!=='string'||p.description.trim().length<70||p.description.length>160)issues.push('review_description_length');if(!p.keyword?.trim())issues.push('missing_keyword');if(!p.review_note?.trim())issues.push('missing_review');return {page_id:p.page_id,issues,indexing_enabled:false};}),external_sync:false};
}
