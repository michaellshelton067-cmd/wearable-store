import {catalog} from './commerce.mjs';
const int=(n,max)=>Number.isSafeInteger(n)&&n>=0&&n<=max;
const str=(v,max)=>typeof v==='string'&&v.trim().length>0&&v.length<=max;
const skuSet=new Set(catalog.map(r=>r.sku));
export function customerReview(input){
 const {reference,segment,consent}=input||{};
 if(!str(reference,64)||!/^[A-Za-z0-9_-]+$/.test(reference)||!['retail','business','unknown'].includes(segment)||!['unknown','granted','withdrawn'].includes(consent))throw Error('Invalid customer draft');
 return {reference,segment,consent,mode:'draft',contact_enabled:false,personal_data_included:false};
}
export function supplierDraft(input){
 const {name,reference,lead_days,evidence}=input||{};
 if(!str(name,120)||!str(reference,64)||!int(lead_days,365)||!str(evidence,500))throw Error('Invalid supplier draft');
 return {name:name.trim(),reference:reference.trim(),lead_days,evidence:evidence.trim(),verification:'unverified',ordering_enabled:false};
}
export function purchaseOrderDraft(input){
 const {supplier_reference,items}=input||{};
 if(!str(supplier_reference,64)||!Array.isArray(items)||!items.length||items.length>48)throw Error('Invalid purchase order');
 const seen=new Set();
 const lines=items.map(r=>{
 if(!r||!skuSet.has(r.sku)||seen.has(r.sku)||!int(r.quantity,10000)||r.quantity===0||!int(r.unit_cost_cents,100000000))throw Error('Invalid purchase order line');
 seen.add(r.sku);return {sku:r.sku,quantity:r.quantity,unit_cost_cents:r.unit_cost_cents,total_cents:r.quantity*r.unit_cost_cents};
 });
 return {supplier_reference,lines,currency:'USD',subtotal_cents:lines.reduce((a,r)=>a+r.total_cents,0),shipping_cents:null,tax_cents:null,status:'draft',submit_enabled:false};
}
export function shippingReturnsDraft(input){
 const {shipping_cents,free_shipping_threshold_cents,handling_days,return_window_days}=input||{};
 if(!int(shipping_cents,100000000)||!(free_shipping_threshold_cents===null||int(free_shipping_threshold_cents,100000000)&&free_shipping_threshold_cents>0)||!int(handling_days,90)||!int(return_window_days,365))throw Error('Invalid shipping or returns policy');
 return {shipping_cents,free_shipping_threshold_cents,handling_days,return_window_days,currency:'USD',region:'US',mode:'draft',policy_published:false,labels_enabled:false,refunds_enabled:false};
}
export function promotionPreview(input){
 const {code,kind,value,subtotal_cents}=input||{};
 if(typeof code!=='string'||!/^[A-Z0-9_-]{3,32}$/.test(code)||!int(subtotal_cents,1000000000)||!int(value,1000000000)||value===0||!['percent','fixed'].includes(kind)||(kind==='percent'&&value>100))throw Error('Invalid promotion');
 const discount=Math.min(subtotal_cents,kind==='percent'?Math.floor(subtotal_cents*value/100):value);
 return {code,kind,value,subtotal_cents,discount_cents:discount,total_cents:subtotal_cents-discount,currency:'USD',mode:'preview',active:false,checkout_enabled:false};
}
export function googleReadiness(env=process.env){
 return {mode:'configuration-review',external_sync:false,services:[
 {name:'Merchant Center',configured:!!(env.GOOGLE_MERCHANT_ACCOUNT_ID&&env.GOOGLE_MERCHANT_CREDENTIALS),requires:['merchant account verification','product and policy review']},
 {name:'Search Console',configured:!!env.GOOGLE_SEARCH_CONSOLE_PROPERTY,requires:['verified domain ownership']},
 {name:'GA4',configured:!!env.GA4_MEASUREMENT_ID,requires:['consent review','event validation']},
 {name:'Google Ads',configured:!!(env.GOOGLE_ADS_CUSTOMER_ID&&env.GOOGLE_ADS_DEVELOPER_TOKEN),requires:['account authorization','conversion tracking','budget approval']}
 ].map(s=>({...s,status:s.configured?'configuration_present_unverified':'not_configured',connected:false}))};
}
export const draftHandlers=Object.freeze({customer:customerReview,supplier:supplierDraft,purchase:purchaseOrderDraft,shipping:shippingReturnsDraft,promotion:promotionPreview});
