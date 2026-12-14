import {catalog} from './commerce.mjs';
const ref=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,64}$/.test(v);
const cents=v=>Number.isSafeInteger(v)&&v>=0&&v<=1000000000;
export function paymentPreview(input,env=process.env){
 const {reference,amount_cents,currency}=input||{};
 if(!ref(reference)||!cents(amount_cents)||amount_cents===0||currency!=='USD')throw Error('Invalid payment preview');
 return {reference,amount_cents,currency,mode:'disabled',provider:env.PAYMENT_PROVIDER==='stripe'?'stripe':'not_selected',charge_enabled:false,refund_enabled:false,provider_verified:false};
}
export function emailPreview(input){
 const {reference,template}=input||{};
 if(!ref(reference)||!['order_confirmation','shipment_notice','return_received','cart_reminder'].includes(template))throw Error('Invalid email preview');
 const messages={order_confirmation:['Order update','Your order reference is '+reference+'. Please review the status in your account.'],shipment_notice:['Shipment update','A shipment update is available for '+reference+'.'],return_received:['Return update','A return update is available for '+reference+'.'],cart_reminder:['Your saved cart','Your saved cart reference is '+reference+'.']};
 return {reference,template,subject:messages[template][0],text:messages[template][1],mode:'preview',send_enabled:false};
}
export function recoveryPreview(input){
 const {reference,consent,age_hours,converted,items}=input||{};
 if(!ref(reference)||!['granted','unknown','withdrawn'].includes(consent)||!Number.isInteger(age_hours)||age_hours<0||age_hours>720||typeof converted!=='boolean'||!Array.isArray(items)||items.length<1||items.length>48)throw Error('Invalid recovery preview');
 const seen=new Set();for(const i of items){if(!i||!catalog.some(v=>v.sku===i.sku)||seen.has(i.sku)||!Number.isInteger(i.quantity)||i.quantity<1||i.quantity>9)throw Error('Invalid recovery item');seen.add(i.sku);}
 const reasons=[];if(consent!=='granted')reasons.push('consent_not_granted');if(converted)reasons.push('already_converted');if(age_hours<24||age_hours>168)reasons.push('outside_review_window');
 return {reference,eligible_for_manual_review:reasons.length===0,reasons,mode:'preview',send_enabled:false,scheduling_enabled:false};
}
export function exportBusinessReport(report){
 if(!report||!Array.isArray(report.groups)||report.groups.some(r=>!['customer','supplier','purchase'].includes(r.kind)||!['draft','reviewed','approved_internal','canceled'].includes(r.state)||!Number.isSafeInteger(r.count)||r.count<0))throw Error('Invalid business report');
 return 'kind,state,count\r\n'+report.groups.map(r=>[r.kind,r.state,r.count].join(',')).join('\r\n')+'\r\n';
}
export function createAuthThrottle({now=Date.now,limit=10,windowMs=60000,maxKeys=1024}={}){
 const failures=new Map();
 function sweep(t){for(const [k,v] of failures)if(v.until<=t)failures.delete(k);}
 return {blocked(key){const t=now();sweep(t);return (failures.get(key)?.count||0)>=limit;},fail(key){const t=now();sweep(t);if(!failures.has(key)&&failures.size>=maxKeys)return;const v=failures.get(key)||{count:0,until:t+windowMs};v.count++;failures.set(key,v);},clear(key){failures.delete(key);}};
}
