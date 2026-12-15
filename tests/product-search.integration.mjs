import test from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import {searchProducts} from '../src/product-search.mjs';

test('500 mapped products with identical titles paginate without repeats',async t=>{
  assert.equal(process.env.STACK_CI_TEST,'true');
  const db=new pg.Client({database:'wearable_product_ci',host:'127.0.0.1',user:'ci'});
  await db.connect();
  try{
    await db.query('BEGIN');
    await db.query(`WITH added AS (
      INSERT INTO wearable_draft.product_identity(product_id,legacy_key)
      SELECT 'sample-'||n,'sample-'||n FROM generate_series(1,500) n RETURNING product_id
    ) INSERT INTO wearable_draft.product_proposal(id,fields)
      SELECT product_id,'{"name":"Test tea","vendor":"Tea sample","category":"Loose leaf"}' FROM added`);
    const ids=new Set(),start=performance.now();
    for(let page=1;page<=20;page++){
      const result=await searchProducts(db,{scope:null},new URLSearchParams({page,q:'tea sample',category:'Loose leaf'}));
      assert.equal(result.total,500);
      assert.equal(result.rows.length,25);
      for(const row of result.rows){
        assert.equal(row.stock,'unknown');
        assert.equal(row.low,null);
        ids.add(row.id);
      }
    }
    assert.equal(ids.size,500);
    t.diagnostic('20 pages including SQL and assertions in '+Math.round(performance.now()-start)+' ms');
  }finally{await db.query('ROLLBACK');await db.end();}
});
