import test from 'node:test';import assert from 'node:assert/strict';import {products} from '../lib/catalog.mjs';import {getPrivateEditorial,validateEditorial,previewEditorial,createEditorialCache} from '../lib/private-editorial.mjs';
const fixture=()=>({schema_version:1,mode:'private-draft',indexing_enabled:false,pages:products.map(p=>({id:p.id,title:null,description:null,revision:0}))});
const env={DRAFT_CATALOG_URL:'http://draft-admin.railway.internal:8080/api/internal/catalog'};
test('private read derives known sibling URL and never follows redirects',async()=>{const d=fixture();Object.assign(d.pages[0],{title:'Reviewed',description:'Reviewed text',review_note:'secret'});const p=await getPrivateEditorial({env,fetchImpl:async(u,o)=>{assert.equal(u.pathname,'/api/internal/editorial');assert.equal(o.redirect,'error');return Response.json(d);}});assert.equal(p.get(d.pages[0].id).title,'Reviewed');assert.equal(p.get(d.pages[0].id).review_note,undefined);});
test('reject public endpoint, public networking, duplicates and indexing',async()=>{await assert.rejects(()=>getPrivateEditorial({env:{DRAFT_CATALOG_URL:'https://example.com/api/internal/catalog'}}));await assert.rejects(()=>getPrivateEditorial({env:{...env,RAILWAY_PUBLIC_DOMAIN:'example.com'}}));const d=fixture();d.pages[1]=d.pages[0];assert.throws(()=>validateEditorial(d));assert.throws(()=>validateEditorial({...fixture(),indexing_enabled:true}));});
test('unavailable editorial falls back without implying connection',async()=>assert.equal(await previewEditorial('gold',{env,fetchImpl:async()=>Response.json({}, {status:503})}),null));

test('concurrent editorial requests share a load and expire deterministically',async()=>{let calls=0,clock=100;const read=createEditorialCache({load:async()=>new Map([['gold',++calls]]),now:()=>clock,ttlMs:15});const snapshots=await Promise.all(Array.from({length:20},()=>read()));assert.equal(calls,1);assert.ok(snapshots.every(s=>s.get('gold')===1));clock=114;assert.equal((await read()).get('gold'),1);clock=115;assert.equal((await read()).get('gold'),2);});
test('expired data is not served on error and next call retries',async()=>{let calls=0,clock=0;const read=createEditorialCache({load:async()=>{calls++;if(calls===2)throw Error('offline');return new Map([['gold',calls]]);},now:()=>clock,ttlMs:10});assert.equal((await read()).get('gold'),1);clock=10;await assert.rejects(()=>read());assert.equal((await read()).get('gold'),3);});
test('unconfigured editorial results are not cached',async()=>{let calls=0;const read=createEditorialCache({load:async()=>{calls++;return null;}});assert.equal(await read(),null);assert.equal(await read(),null);assert.equal(calls,2);});

test('product artwork accepts only bounded schematic data',()=>{
 const data=fixture();
 const page=data.pages[0];
 const artwork={view:'detail',alt:'Close-up',caption:'Detail',revision:2};
 page.artwork={...artwork,internal:'hidden'};
 assert.deepEqual(validateEditorial(data).get(page.id).artwork,artwork);
 for(const invalid of [{view:'url'},{alt:' '},{caption:'a'.repeat(241)},{revision:0}]){
  page.artwork={...artwork,...invalid};
  assert.throws(()=>validateEditorial(data),/Invalid product media/);
 }
});
