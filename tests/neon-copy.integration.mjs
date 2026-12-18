import test from 'node:test';
import assert from 'node:assert/strict';
import {Client} from 'pg';
import {openPostgresDrafts} from '../src/postgres-drafts.mjs';
import {migrateCatalog} from '../scripts/migrate-neon.mjs';
test('catalog dry run, atomic copy, edited records, audit identity and overwrite refusal', {timeout:60000},async()=>{
 const root=new URL(process.env.PG_TEST_URL||'');
 assert.equal(root.pathname,'/wearable_ci');
 assert.equal(root.hostname,'127.0.0.1');
 const bootstrap=new Client({connectionString:root.toString()});
 try{await bootstrap.connect();await bootstrap.query('CREATE DATABASE wearable_ci_source');await bootstrap.query('CREATE DATABASE wearable_ci_target');}
 finally{await bootstrap.end();}
 const src=new URL(root),dst=new URL(root);src.pathname='/wearable_ci_source';dst.pathname='/wearable_ci_target';
 const stores=await openPostgresDrafts(src.toString());let sku;
 try{sku=(await stores.db.list())[0].sku;
 await stores.db.update(sku,{revision:0,retail_price_cents:43000,source_note:'Synthetic migration fixture'});
 await stores.editorial.update('gold',{revision:0,title:'Synthetic editorial'});
 await stores.editorial.media.update('gold',{revision:0,view:'detail',alt:'Gold close-up',caption:''});
 await stores.editorial.media.update('gold',{revision:1,view:'overhead',alt:'Gold overhead',caption:'Copy test'});
 }finally{await stores.close();}
 const s=new Client({connectionString:src.toString()}),t=new Client({connectionString:dst.toString()});
 try{
 await s.connect();await t.connect();
 const pre=await migrateCatalog(s,t);assert.equal(pre.mode,'dry-run');assert.deepEqual(pre.counts,{variants:48,editorial:6,product_media:2,editorial_audit:1,audit:1});
 assert.equal((await t.query("SELECT 1 FROM pg_namespace WHERE nspname='wearable_draft'")).rowCount,0);
 const result=await migrateCatalog(s,t,{apply:true});assert.equal(result.digest,pre.digest);
 assert.equal((await t.query('SELECT retail_price_cents,revision FROM wearable_draft.variants WHERE sku=$1',[sku])).rows[0].retail_price_cents,43000);
 assert.equal((await t.query("SELECT title FROM wearable_draft.editorial WHERE page_id='gold'")).rows[0].title,'Synthetic editorial');
 const audit=(await t.query('SELECT id FROM wearable_draft.audit')).rows[0].id;assert.equal(audit,'1');
 await assert.rejects(migrateCatalog(s,t,{apply:true}),/refusing overwrite/);
 assert.equal((await t.query('SELECT count(*)::integer AS n FROM wearable_draft.variants')).rows[0].n,48);
 }finally{await Promise.allSettled([s.end(),t.end()]);}
 const migrated=await openPostgresDrafts(dst.toString());
 try{
 assert.equal((await migrated.editorial.audit()).filter(e=>e.kind==='editorial').length,1);
 assert.deepEqual((await migrated.editorial.media.history('gold')).versions.map(v=>v.view),['overhead','detail','angled']);
 await migrated.db.update(sku,{revision:1,retail_price_cents:44000,source_note:'Synthetic migration fixture'});assert.equal((await migrated.db.audit())[0].id,'2');}finally{await migrated.close();}
});
