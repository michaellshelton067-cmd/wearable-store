import test from 'node:test';import assert from 'node:assert/strict';
import {customerReview,supplierDraft,purchaseOrderDraft,shippingReturnsDraft,promotionPreview,googleReadiness} from '../src/business-workflows.mjs';
import {accessRole,permits,createRequestMonitor} from '../src/admin-security.mjs';
import {catalog} from '../src/commerce.mjs';
test('customer and supplier previews never trigger external action',()=>{
 assert.equal(customerReview({reference:'C-1',segment:'retail',consent:'unknown'}).contact_enabled,false);
 assert.throws(()=>customerReview({reference:'person@example.invalid',segment:'retail',consent:'unknown'}));
 assert.equal(supplierDraft({name:'Example',reference:'SUP-1',lead_days:5,evidence:'review pending'}).ordering_enabled,false);
});
test('purchase totals are accurate and reject duplicates and invalid quantities',()=>{
 const line={sku:catalog[0].sku,quantity:3,unit_cost_cents:1234};
 assert.equal(purchaseOrderDraft({supplier_reference:'S1',items:[line]}).subtotal_cents,3702);
 assert.throws(()=>purchaseOrderDraft({supplier_reference:'S1',items:[line,line]}));
 assert.throws(()=>purchaseOrderDraft({supplier_reference:'S1',items:[{...line,quantity:0}]}));
});
test('policy and promotion previews remain inactive and discounts cannot exceed subtotal',()=>{
 const policy=shippingReturnsDraft({shipping_cents:500,free_shipping_threshold_cents:null,handling_days:2,return_window_days:30});
 assert.equal(policy.policy_published,false);assert.equal(policy.refunds_enabled,false);
 const p=promotionPreview({code:'TEST10',kind:'percent',value:10,subtotal_cents:999});assert.equal(p.discount_cents,99);assert.equal(p.total_cents,900);assert.equal(p.active,false);
 assert.equal(promotionPreview({code:'TEST20',kind:'fixed',value:2000,subtotal_cents:999}).total_cents,0);
 assert.throws(()=>promotionPreview({code:'TEST20',kind:'percent',value:101,subtotal_cents:999}));
});
test('Google readiness does not expose secrets or claim live connectivity',()=>{
 const r=googleReadiness({GOOGLE_ADS_CUSTOMER_ID:'test-id',GOOGLE_ADS_DEVELOPER_TOKEN:'secret-test-value'});
 assert.equal(r.external_sync,false);assert.equal(r.services[3].configured,true);assert.equal(r.services[3].connected,false);assert.doesNotMatch(JSON.stringify(r),/secret-test-value/);
});
test('viewer cannot mutate or export sensitive data, owner retains access',()=>{
 const owner='a'.repeat(64),viewer='b'.repeat(64);
 assert.equal(accessRole('Bearer '+owner,owner,viewer),'owner');assert.equal(accessRole('Bearer '+viewer,owner,viewer),'viewer');assert.equal(accessRole('Bearer wrong',owner,viewer),null);
 assert.equal(permits('viewer','GET','/api/admin/orders'),true);assert.equal(permits('viewer','GET','/api/admin/snapshot'),false);assert.equal(permits('viewer','PATCH','/api/admin/variants/test'),false);assert.equal(permits('owner','GET','/api/admin/snapshot'),true);
});
test('monitor redacts record identifiers and bounds retained events',()=>{
 const m=createRequestMonitor({now:()=>0,maxEvents:2});
 for(let i=0;i<3;i++)m.record({method:'PATCH',path:'/api/admin/variants/private-id',status:403,duration_ms:1});
 const r=m.report();assert.equal(r.requests,3);assert.equal(r.recent.length,2);assert.doesNotMatch(JSON.stringify(r),/private-id/);assert.equal(r.persistent,false);
});
