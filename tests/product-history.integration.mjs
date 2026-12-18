import assert from 'node:assert/strict';
import test from 'node:test';
import {randomUUID} from 'node:crypto';
import pg from 'pg';
import {productWorkspace} from '../src/product-workspace.mjs';
import {initializeDraftSchema} from '../src/postgres-drafts.mjs';

test('SKU proposals and archive preserve the original Medusa order snapshots',async()=>{
  assert.equal(process.env.STACK_CI_TEST,'true');
  assert.equal(process.env.PGHOST,'127.0.0.1');
  assert.equal(process.env.PGUSER,'ci');
  const med=new pg.Client({database:'wearable_medusa'});
  const pool=new pg.Pool({database:'wearable_product_ci'});
  await med.connect();
  await initializeDraftSchema(pool);
  const db=await pool.connect();
  try{
    const orders=async()=>(await med.query(`SELECT v.product_id,v.id,v.sku,l.variant_sku,md5(to_jsonb(l)::text) AS fingerprint
      FROM order_line_item l JOIN product_variant v ON l.variant_id=v.id
      WHERE v.sku LIKE 'OR5-%' ORDER BY l.id`)).rows;
    const before=await orders();
    assert.ok(before.length);
    const {product_id:id,id:variant,sku}=before[0];
    assert.equal(before[0].variant_sku,sku);
    await db.query('BEGIN');
    const store=productWorkspace(db,(c,fn)=>fn(c));
    const actor={id:'history',can:key=>['read','commerce','archive'].includes(key),scope:[id]};
    const row=await store.read(id,actor);
    const variants=row.fields.variants.map(v=>v.id===variant?{...v,sku:'PROPOSED-'+randomUUID()}:v);
    const request={operation:randomUUID(),revision:row.revision,reason:'Snapshot rehearsal',patch:{variants}};
    const edited=await store.save(id,actor,request);
    assert.notEqual(edited.fields.variants.find(v=>v.id===variant).sku,sku);
    assert.deepEqual(await orders(),before);
    const archived=await store.save(id,actor,{operation:randomUUID(),revision:edited.revision,
      action:'archive',reason:'Referenced product'});
    assert.equal(archived.status,'archived');
    await assert.rejects(store.save(id,actor,{...request,operation:randomUUID(),revision:archived.revision}),/Revision conflict/);
    assert.deepEqual(await orders(),before);
  }finally{
    await db.query('ROLLBACK');
    db.release();
    await Promise.all([pool.end(),med.end()]);
  }
});
