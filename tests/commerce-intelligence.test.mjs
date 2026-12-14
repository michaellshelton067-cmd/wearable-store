import test from 'node:test';import assert from 'node:assert/strict';
import {catalog} from '../src/commerce.mjs';
import {reconcileInventory,pricingRule,segmentCustomers,marketingRule,contentBrief,seoAudit} from '../src/commerce-intelligence.mjs';
import {createAggregateCache} from '../src/aggregate-cache.mjs';
import {generateContentDraft} from '../src/ai-content.mjs';
test('multi-supplier reconciliation distinguishes unknown from zero and ignores stale observations',()=>{
 const now=Date.parse('2026-12-14T12:00:00Z'),sku=catalog[0].sku;
 const make=(supplier_reference,quantity,unit_cost_cents,observed_at)=>({supplier_reference,sku,quantity,unit_cost_cents,observed_at,evidence:'test'});
 const rows=[make('A',3,100,'2026-12-14T10:00:00Z'),make('B',2,80,'2026-12-14T11:00:00Z'),make('C',999,1,'2026-12-10T00:00:00Z')];
 const r=reconcileInventory(rows,{now});const v=r.items.find(x=>x.sku===sku);assert.equal(v.reported_units,5);assert.equal(v.preferred_supplier,'B');assert.equal(r.stale_observations,1);assert.equal(r.items[1].reported_units,null);assert.equal(r.writeback_enabled,false);assert.throws(()=>reconcileInventory([rows[0],rows[0]],{now}));
});
test('pricing rounds up and enforces margin and ceiling',()=>{
 const i={cost_cents:10000,shipping_cents:0,fee_bps:300,target_margin_bps:2000,minimum_cents:0,maximum_cents:20000};
 assert.equal(pricingRule(i).proposed_cents,12988);assert.equal(pricingRule({...i,maximum_cents:10000}).proposed_cents,null);assert.throws(()=>pricingRule({...i,target_margin_bps:9800}));
});
test('customer segmentation and marketing rules preserve consent',()=>{
 assert.equal(segmentCustomers([{segment:'retail',consent:'granted'},{segment:'business',consent:'withdrawn'}]).counts.consented,1);
 const i={trigger:'cart_reminder',consent:'granted',converted:false,age_hours:48};assert.equal(marketingRule(i).eligible,true);assert.equal(marketingRule({...i,consent:'withdrawn'}).eligible,false);assert.equal(marketingRule(i).send_enabled,false);
});
test('template content and SEO audit remain private',()=>{
 assert.equal(contentBrief('gold').ai_generated,false);assert.throws(()=>contentBrief('unknown'));assert.equal(seoAudit([{page_id:'gold',title:'',description:'',keyword:'',review_note:''}]).items[0].issues.length,4);
});
test('aggregate cache serves cached values and falls back on connection errors',async()=>{
 const storage=new Map();const client={get:async k=>storage.get(k),set:async(k,v,mode,ttl)=>{assert.equal(mode,'EX');assert.equal(ttl,30);storage.set(k,v);}};
 const c=createAggregateCache({client});assert.equal((await c.get('catalog-metrics',async()=>({count:48}))).source,'origin');assert.equal((await c.get('catalog-metrics',()=>assert.fail('unexpected load'))).source,'cache');
 const down=createAggregateCache({client:{get:async()=>{throw Error('down')},set:async()=>{throw Error('down')}}});assert.equal((await down.get('seo-audit',async()=>({ok:true}))).value.ok,true);await assert.rejects(c.get('customer-private',async()=>{}));
});
test('AI integration is opt-in and only sends reference catalog data',async()=>{
 assert.equal((await generateContentDraft('gold',{env:{},fetchImpl:()=>assert.fail('network')})).ai_generated,false);
 const draft={title:'Gold catalog preview',description:'Reference finish for review.',keyword:'gold ring',review_note:'Verify before publication.'};
 const r=await generateContentDraft('gold',{env:{AI_CONTENT_ENABLED:'true',OPENAI_API_KEY:'test-key',AI_CONTENT_MODEL:'test-model'},fetchImpl:async(url,opts)=>{assert.equal(url,'https://api.openai.com/v1/responses');const b=JSON.parse(opts.body);assert.equal(b.store,false);assert.equal(b.text.format.strict,true);assert.deepEqual(Object.keys(JSON.parse(b.input)),['catalog_label','reference_description','reference_sizes']);return Response.json({status:'completed',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(draft)}]}]});}});
 assert.equal(r.ai_generated,true);assert.equal(r.human_review_required,true);assert.equal(r.publication_enabled,false);
});
