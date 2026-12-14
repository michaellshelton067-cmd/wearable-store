import test from 'node:test';
import assert from 'node:assert/strict';
import {catalog} from '../src/commerce.mjs';
import {merchantReview,operationsMetrics,orderSummary} from '../src/operations-report.mjs';
const fixture=()=>catalog.map(v=>({...v,reference_price_cents:v.unit_price_cents,revision:0,gtin:null,stock_quantity:null,retail_price_cents:null,supplier_cost_cents:null,source_note:null}));
test('merchant audit covers exact catalog and never authorizes publication',()=>{
 const rows=fixture(),r=merchantReview(rows);assert.equal(r.total,48);assert.equal(r.eligible,0);assert.equal(r.fields_complete,0);assert.equal(r.external_sync,false);
 Object.assign(rows[0],{gtin:'4006381333931',stock_quantity:0,retail_price_cents:50000,supplier_cost_cents:30000,source_note:'test evidence'});
 assert.equal(merchantReview(rows).fields_complete,1);assert.equal(merchantReview(rows).eligible,0);assert.throws(()=>merchantReview(rows.slice(1)));
});
test('analytics distinguishes unknown values from entered zero stock',()=>{
 const rows=fixture();assert.equal(operationsMetrics(rows,[]).entered_stock_units,null);
 Object.assign(rows[0],{stock_quantity:0,retail_price_cents:50000,supplier_cost_cents:30000});
 const m=operationsMetrics(rows,[{title:'Draft',description:'Draft',review_note:'Review'}]);assert.equal(m.entered_stock_units,0);assert.equal(m.mean_entered_gross_margin_percent,40);assert.equal(m.revenue,null);assert.equal(m.conversion_rate,null);assert.equal(m.editorial_complete,1);
});
test('orders use only scoped monitoring role and allowlisted counts',async()=>{
 const env={MEDUSA_MONITOR_DATABASE_URL:'postgresql://medusa_monitor:test@ep-example.us-east-1.aws.neon.tech/wearable_medusa?sslmode=verify-full'};
 const values={orders:0,pending:0,canceled:0,fulfillments:0,shipped:0,delivered:0,inventory_items:48,inventory_levels:0,private_field:'excluded'};
 assert.deepEqual(await orderSummary({env:{}}),{status:'not_connected',counts:null});
 const r=await orderSummary({env,read:async()=>[values]});assert.equal(r.status,'verified_database_counts');assert.equal(r.counts.orders,0);assert.equal(r.counts.inventory_items,48);assert.ok(!Object.hasOwn(r.counts,'private_field'));
 assert.equal((await orderSummary({env,read:async()=>[{...values,orders:-1}]})).status,'unavailable');
 assert.equal((await orderSummary({env:{MEDUSA_MONITOR_DATABASE_URL:env.MEDUSA_MONITOR_DATABASE_URL.replace('verify-full','disable')},read:async()=>{throw Error('must not query')}})).status,'unavailable');
});
