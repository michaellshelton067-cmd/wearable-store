import test from 'node:test';
import assert from 'node:assert/strict';
import {recordDraft,validateTransition} from '../src/business-records.mjs';
import {paymentPreview,emailPreview,recoveryPreview,exportBusinessReport,createAuthThrottle} from '../src/commerce-services.mjs';
import {catalog} from '../src/commerce.mjs';
test('business records validate references and internal purchase transitions',()=>{
 const r=recordDraft('customer',{reference:'C-1',segment:'retail',consent:'unknown'});
 assert.equal(r.payload.contact_enabled,false);assert.equal(r.state,'draft');
 assert.throws(()=>recordDraft('supplier',{name:'Supplier',reference:'bad ref',lead_days:4,evidence:'Review'}));
 const order={kind:'purchase',state:'draft',revision:0};
 assert.equal(validateTransition(order,{revision:0,state:'reviewed'}),'reviewed');
 assert.throws(()=>validateTransition(order,{revision:0,state:'approved_internal'}));
 assert.throws(()=>validateTransition(order,{revision:1,state:'reviewed'}),/Revision conflict/);
 assert.throws(()=>validateTransition({...order,state:'canceled'},{revision:0,state:'reviewed'}));
});
test('payment and email interfaces cannot charge or send',()=>{
 assert.equal(paymentPreview({reference:'P1',amount_cents:1500,currency:'USD'},{PAYMENT_PROVIDER:'stripe'}).charge_enabled,false);
 assert.throws(()=>paymentPreview({reference:'P1',amount_cents:0,currency:'USD'}));
 assert.equal(emailPreview({reference:'O1',template:'shipment_notice'}).send_enabled,false);
 assert.throws(()=>emailPreview({reference:'O1',template:'custom'}));
});
test('cart recovery requires consent, valid items, age and no conversion',()=>{
 const input={reference:'C1',consent:'granted',age_hours:48,converted:false,items:[{sku:catalog[0].sku,quantity:1}]};
 assert.equal(recoveryPreview(input).eligible_for_manual_review,true);
 assert.equal(recoveryPreview(input).send_enabled,false);
 for(const p of [{consent:'unknown'},{converted:true},{age_hours:1}])assert.equal(recoveryPreview({...input,...p}).eligible_for_manual_review,false);
 assert.throws(()=>recoveryPreview({...input,items:[{sku:'unknown',quantity:1}]}));
});
test('report export only allows known states and integer counts',()=>{
 assert.equal(exportBusinessReport({groups:[{kind:'customer',state:'draft',count:1}]}),'kind,state,count\r\ncustomer,draft,1\r\n');
 assert.throws(()=>exportBusinessReport({groups:[{kind:'=formula',state:'draft',count:1}]}));
});
test('auth throttle limits failures, expires and clears success',()=>{
 let time=0;const t=createAuthThrottle({now:()=>time,limit:2,windowMs:100});
 t.fail('peer');assert.equal(t.blocked('peer'),false);t.fail('peer');assert.equal(t.blocked('peer'),true);assert.equal(t.blocked('other'),false);time=101;assert.equal(t.blocked('peer'),false);t.fail('peer');t.clear('peer');assert.equal(t.blocked('peer'),false);
});
