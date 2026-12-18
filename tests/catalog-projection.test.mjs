import test from 'node:test';
import assert from 'node:assert/strict';
import {openDraftDb} from '../src/draft-db.mjs';
import {projectDraftCatalog} from '../src/catalog-projection.mjs';
test('allowlisted projection omits sensitive admin fields and never enables commerce',()=>{
 const db=openDraftDb();
 try{const r=db.list()[0];db.update(r.sku,{revision:0,retail_price_cents:12345,supplier_cost_cents:100,stock_quantity:10,gtin:'4006381333931',source_note:'Private fixture'});const p=projectDraftCatalog(db.list());assert.equal(p.variants.length,48);const v=p.variants.find(x=>x.sku===r.sku);assert.equal(v.draft_price_cents,12345);assert.deepEqual(Object.keys(v).sort(),['draft_price_cents','id','reference_price_cents','revision','size','sku']);assert.equal(p.checkout_available,false);assert.equal(p.inventory_verified,false);assert.throws(()=>projectDraftCatalog(db.list().slice(1)));}finally{db.close();}
});
