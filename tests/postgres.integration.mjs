import test from 'node:test';
import assert from 'node:assert/strict';
import {openPostgresDrafts} from '../src/postgres-drafts.mjs';
test('PostgreSQL draft storage: seed, validation, concurrent revisions, unique GTIN, audit and editorial', {timeout:30000}, async()=>{
 const url=process.env.PG_TEST_URL;
 assert.ok(url,'PG_TEST_URL must point to a disposable test database');
 assert.equal(new URL(url).pathname,'/wearable_ci','Use only the dedicated wearable_ci test database');
 let s=await openPostgresDrafts(url);
 try{
 const rows=await s.db.list();assert.equal(rows.length,48);assert.equal((await s.editorial.list()).length,6);
 const [a,b]=rows;assert.equal(a.revision,0);assert.equal(a.gtin,null);
 await assert.rejects(s.db.update(a.sku,{revision:0,stock_quantity:3}),/source/i);
 await assert.rejects(s.db.update(a.sku,{revision:0,gtin:'4006381333932',source_note:'Test'}),/GTIN/);
 const results=await Promise.allSettled([s.db.update(a.sku,{revision:0,stock_quantity:0,gtin:'4006381333931',source_note:'Synthetic fixture'}),s.db.update(a.sku,{revision:0,stock_quantity:1,gtin:'4006381333931',source_note:'Synthetic fixture'})]);
 assert.equal(results.filter(r=>r.status==='fulfilled').length,1);assert.match(results.find(r=>r.status==='rejected').reason.message,/Revision conflict/);
 await assert.rejects(s.db.update(b.sku,{revision:0,gtin:'4006381333931',source_note:'Synthetic fixture'}),/already assigned/);
 assert.equal((await s.db.get(b.sku)).revision,0);assert.equal((await s.db.audit()).length,1);
 await s.editorial.update('gold',{revision:0,title:'Test draft',review_note:'Synthetic fixture'});
 await assert.rejects(s.editorial.update('gold',{revision:0,title:'Conflict'}),/Revision conflict/);
 const patch={revision:0,view:'detail',alt:'Gold close-up',caption:'Test caption'};
 const writes=await Promise.allSettled([s.editorial.media.update('gold',patch),s.editorial.media.update('gold',patch)]);
 assert.equal(writes.filter(r=>r.status==='fulfilled').length,1);
 assert.match(writes.find(r=>r.status==='rejected').reason.message,/Revision conflict/);
 await assert.rejects(s.editorial.media.update('gold',{...patch,revision:4}),/Revision conflict/);
 assert.equal((await s.editorial.media.latest())[0].alt,patch.alt);
 assert.equal((await s.db.overview()).publication_enabled,false);
 await s.close();s=await openPostgresDrafts(url);assert.equal((await s.db.get(a.sku)).revision,1);assert.equal((await s.editorial.list()).find(r=>r.page_id==='gold').title,'Test draft');
 const log=await s.editorial.audit();
 assert.equal(log.length,2);
 assert.deepEqual(JSON.parse(log.find(e=>e.kind==='editorial').changed_fields),['title','review_note']);
 assert.ok(!JSON.stringify(log).includes('Synthetic fixture'));
 assert.deepEqual((await s.editorial.media.history('gold')).versions.map(v=>v.revision),[1,0]);
 }finally{await s.close();}
});
