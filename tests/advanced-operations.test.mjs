import test from 'node:test';
import assert from 'node:assert/strict';
import {catalog} from '../src/commerce.mjs';
import {products} from '../src/catalog-intelligence.mjs';
import {merchantReviewCsv,inventoryAlerts,campaignDraft,createDraftSnapshot,verifyDraftSnapshot,recentOrders} from '../src/advanced-operations.mjs';
const variants=()=>catalog.map(v=>({...v,reference_price_cents:v.unit_price_cents,revision:0,gtin:null,stock_quantity:null,retail_price_cents:null,supplier_cost_cents:null,source_note:null}));
const editorial=()=>products.map(p=>({page_id:p.id,title:'',description:'',keyword:'',review_note:'',revision:0}));
test('merchant export is a review worksheet, never an uploadable live offer',()=>{
 const csv=merchantReviewCsv(variants());assert.equal(csv.trim().split('\n').length,49);assert.match(csv,/publication_eligible/);assert.match(csv,/"false","true"/);assert.doesNotMatch(csv,/supplier_cost_cents/);
});
test('inventory distinguishes missing, zero and low quantities',()=>{
 const r=variants();r[0].stock_quantity=0;r[1].stock_quantity=2;r[2].stock_quantity=12;
 const x=inventoryAlerts(r);assert.equal(x.unknown,45);assert.equal(x.out_of_stock,1);assert.equal(x.low_stock,1);assert.equal(x.inventory_verified,false);assert.throws(()=>inventoryAlerts(r,-1));
});
test('campaign planner validates budget and encodes draft tracking links without launches',()=>{
 const input={name:'Winter Campaign',channel:'google-search',productId:'gold',objective:'traffic',daily_budget_cents:1500};
 const d=campaignDraft(input);assert.equal(d.monthly_budget_estimate_cents,45000);assert.match(d.landing_path,/utm_campaign=winter-campaign/);assert.equal(d.launch_enabled,false);assert.equal(d.external_sync,false);assert.throws(()=>campaignDraft({...input,daily_budget_cents:-1}));assert.throws(()=>campaignDraft({...input,productId:'unknown'}));
});
test('catalog snapshot integrity validates round trip and rejects tampering',()=>{
 const snapshot=createDraftSnapshot(variants(),editorial());
 assert.deepEqual(verifyDraftSnapshot(JSON.parse(JSON.stringify(snapshot))),{status:'verified',variants:48,editorial:6,restore_enabled:false});
 snapshot.data.variants[0].revision=10;assert.throws(()=>verifyDraftSnapshot(snapshot));
});
test('recent orders read only scoped fields and distinguish disconnected from empty',async()=>{
 const env={MEDUSA_MONITOR_DATABASE_URL:'postgresql://medusa_monitor:test@ep-example.us-east-1.aws.neon.tech/wearable_medusa?sslmode=verify-full'};
 assert.equal((await recentOrders({env:{}})).items,null);
 assert.deepEqual((await recentOrders({env,read:async()=>[]})).items,[]);
 const row={order_number:1,status:'pending',created_at:'2026-01-01T00:00:00Z',fulfillments:0,shipped:0,delivered:0,email:'excluded'};
 const r=await recentOrders({env,read:async()=>[row]});assert.equal(r.items.length,1);assert.ok(!Object.hasOwn(r.items[0],'email'));
 assert.equal((await recentOrders({env,read:async()=>[{...row,status:'unknown'}]})).status,'unavailable');
});
