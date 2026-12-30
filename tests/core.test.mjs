import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {catalog,quote} from '../src/commerce.mjs';
import {selection,readiness,productGroupDraft,validGtin,contribution,pageMetadata} from '../src/catalog-intelligence.mjs';
import {openDraftDb} from '../src/draft-db.mjs';
import {openEditorial,workspaceStatus} from '../src/workspace.mjs';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

test('retired product catalogue is empty and quotes reject removed variants',()=>{
 assert.equal(catalog.length,0);
 assert.equal(quote,quote);
 assert.throws(()=>quote({items:[{id:'gold',size:6,qty:1}]}),/Unknown variant/);
});
test('SEO and product-group output contain no retired products',()=>{
 assert.equal(selection('gold','10'),null);
 assert.equal(pageMetadata('gold'),null);
 const r=readiness();assert.equal(r.catalog_count,0);assert.equal(r.finishes,0);assert.equal(r.rows.length,0);
 assert.equal(productGroupDraft().hasVariant.length,0);
});
test('GTIN and contribution checks remain available',()=>{
 assert.equal(validGtin('4006381333931'),true);
 assert.equal(validGtin('4006381333932'),false);
 assert.equal(validGtin('00000000'),false);
 assert.equal(contribution({price_cents:39900,cost_cents:28000,shipping_cents:1000,fees_cents:1200,ads_cents:4000,returns_reserve_cents:0}).contribution_cents,5700);
});
test('opening an existing draft database removes retired OR5 variants and keeps unrelated records',()=>{
 const dir=mkdtempSync(join(tmpdir(),'wearable-cleanup-'));const file=join(dir,'db.sqlite');
 const legacy=new DatabaseSync(file);
 legacy.exec(`PRAGMA foreign_keys=ON;
 CREATE TABLE variants(sku TEXT PRIMARY KEY, finish TEXT NOT NULL, size INTEGER NOT NULL, reference_price_cents INTEGER NOT NULL, gtin TEXT UNIQUE, stock_quantity INTEGER, retail_price_cents INTEGER, supplier_cost_cents INTEGER, source_note TEXT, revision INTEGER NOT NULL DEFAULT 0, updated_at TEXT);
 CREATE TABLE audit(id INTEGER PRIMARY KEY, sku TEXT NOT NULL REFERENCES variants(sku), old_revision INTEGER NOT NULL, new_revision INTEGER NOT NULL, changed_fields TEXT NOT NULL, created_at TEXT NOT NULL);
 INSERT INTO variants(sku,finish,size,reference_price_cents) VALUES('OR5-GOLD-6','Gold',6,49900),('OTHER-ITEM-1','Other item',1,1000);
 INSERT INTO audit(sku,old_revision,new_revision,changed_fields,created_at) VALUES('OR5-GOLD-6',0,1,'["stock_quantity"]','2026-01-01T00:00:00.000Z'),('OTHER-ITEM-1',0,1,'["stock_quantity"]','2026-01-01T00:00:00.000Z');`);
 legacy.close();
 const db=openDraftDb(file);
 try{
  assert.deepEqual(db.list().map(v=>v.sku),['OTHER-ITEM-1']);
  assert.deepEqual(db.audit().map(v=>v.sku),['OTHER-ITEM-1']);
  assert.equal(db.overview().count,1);
 }finally{db.close();rmSync(dir,{recursive:true,force:true});}
});
test('editorial workspace and readiness remain private and unpublished',()=>{
 const ed=openEditorial();const db=openDraftDb();
 try{
  assert.equal(ed.list().length,0);
  const w=workspaceStatus(db.list(),ed.list());
  assert.equal(w.total,0);assert.equal(w.editorial_count,0);
  assert.equal(w.publication_enabled,false);assert.equal(w.checkout_enabled,false);
 }finally{ed.close();db.close();}
});
