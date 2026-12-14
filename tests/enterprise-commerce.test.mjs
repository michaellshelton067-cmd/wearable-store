import test from 'node:test';import assert from 'node:assert/strict';
import {catalog} from '../src/commerce.mjs';
import {procurementPlan,reconcileSettlement,profitReport,funnelReport,experimentAssignment,experimentReport,supportDraft,assistantReview,integrationRegistry,readSupplierFeed} from '../src/enterprise-commerce.mjs';
test('procurement respects demand, supplier quantity and budget',()=>{
 const i={sku:catalog[0].sku,on_hand:2,target_units:20,inbound_units:3,supplier_units:10,unit_cost_cents:1000,budget_cents:6000};
 const r=procurementPlan(i);assert.equal(r.proposed_units,6);assert.equal(r.remaining_shortage,9);assert.equal(r.estimated_cost_cents,6000);assert.equal(r.submit_enabled,false);assert.throws(()=>procurementPlan({...i,unit_cost_cents:0}));
});
test('settlement report detects matched, missing, unexpected and differing records',()=>{
 const expected=['A','B','C'].map(reference=>({reference,gross_cents:1000,refund_cents:100,fee_cents:50}));
 const settled=[{reference:'A',net_cents:850},{reference:'B',net_cents:800},{reference:'D',net_cents:100}];
 const r=reconcileSettlement({expected,settled});assert.equal(r.matched,1);assert.equal(r.exceptions,3);assert.equal(r.rows.find(x=>x.reference==='B').difference_cents,-50);assert.equal(r.provider_verified,false);assert.throws(()=>reconcileSettlement({expected:[expected[0],expected[0]],settled}));
});
test('profitability and funnel distinguish unavailable rates from zero',()=>{
 const r=profitReport({gross_cents:10000,refund_cents:1000,cost_cents:4000,shipping_cents:500,fees_cents:200,marketing_cents:300});assert.equal(r.contribution_cents,4000);assert.equal(r.actuals_verified,false);
 assert.equal(funnelReport({visits:100,product_views:50,cart_adds:20,checkout_starts:10,orders:5}).conversion_rate,.05);
 assert.equal(funnelReport({visits:0,product_views:0,cart_adds:0,checkout_starts:0,orders:0}).conversion_rate,null);
 assert.throws(()=>funnelReport({visits:1,product_views:2,cart_adds:0,checkout_starts:0,orders:0}));
});
test('private experiments are deterministic and never claim a winner',()=>{
 const i={experiment:'TEST',anonymous_reference:'A1'};assert.deepEqual(experimentAssignment(i),experimentAssignment(i));
 const r=experimentReport({control_visits:100,control_conversions:10,variant_visits:100,variant_conversions:12});assert.equal(r.winner,null);assert.equal(r.automatic_rollout,false);assert.ok(Math.abs(r.relative_lift-.2)<1e-9);
});
test('support and rules-based assistant avoid external actions',()=>{
 assert.equal(supportDraft({reference:'C1',category:'returns',summary:'Internal review'}).refund_enabled,false);
 const r=assistantReview({variants:48,price_records:0,editorial_records:6,editorial_complete:0});assert.equal(r.ai_generated,false);assert.equal(r.recommendations.length,3);
 assert.doesNotMatch(JSON.stringify(integrationRegistry({STRIPE_TEST_SECRET_KEY:'secret-value'})),/secret-value/);
});
test('supplier connector is opt-in, read-only, and restricts destinations',async()=>{
 const env={SUPPLIER_FEED_ENABLED:'true',SUPPLIER_FEED_URL:'https://api.example.com/stock',SUPPLIER_FEED_ALLOWED_DOMAIN:'example.com',SUPPLIER_FEED_TOKEN:'test-token',SUPPLIER_FEED_REFERENCE:'SUP1'};
 await assert.rejects(readSupplierFeed({env:{...env,SUPPLIER_FEED_URL:'https://evil-example.com/stock'},fetchImpl:()=>assert.fail('network')}));
 const result=await readSupplierFeed({env,fetchImpl:async(url,opts)=>{assert.equal(url,env.SUPPLIER_FEED_URL);assert.equal(opts.redirect,'error');return Response.json([{sku:catalog[0].sku,quantity:4,unit_cost_cents:1000,observed_at:'2026-12-14T00:00:00Z',evidence:'Test'}]);}});
 assert.equal(result.observations[0].supplier_reference,'SUP1');assert.equal(result.writeback_enabled,false);
});

test('AI assistant uses only the four aggregate counts and remains disabled by default',async()=>{
 const {enterpriseAssistant}=await import('../src/enterprise-assistant.mjs');
 const m={variants:48,price_records:0,editorial_records:6,editorial_complete:0,customer_email:'excluded@example.invalid'};
 assert.equal((await enterpriseAssistant(m,{env:{},fetchImpl:()=>assert.fail('network')})).ai_generated,false);
 const result=await enterpriseAssistant(m,{env:{AI_ASSISTANT_ENABLED:'true',OPENAI_API_KEY:'test-key',AI_CONTENT_MODEL:'test-model'},fetchImpl:async(url,opts)=>{assert.equal(url,'https://api.openai.com/v1/responses');const b=JSON.parse(opts.body);assert.equal(b.store,false);assert.deepEqual(JSON.parse(b.input),{variants:48,price_records:0,editorial_records:6,editorial_complete:0});return Response.json({status:'completed',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify({recommendations:['Review pricing records']})}]}]});}});
 assert.equal(result.ai_generated,true);assert.equal(result.external_actions,false);assert.equal(result.human_review_required,true);
});
