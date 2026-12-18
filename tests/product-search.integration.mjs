import test from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import {reportMapping} from '../src/product-integrations.mjs';
import {initializeDraftSchema} from '../src/postgres-drafts.mjs';
import {searchProducts} from '../src/product-search.mjs';

test('500 mapped products with identical titles paginate without repeats',async t=>{
  assert.equal(process.env.STACK_CI_TEST,'true');
  const pool=new pg.Pool({database:'wearable_product_ci',host:'127.0.0.1',user:'ci'});
  await initializeDraftSchema(pool);
  const db=await pool.connect();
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
    const unavailable=await searchProducts(db,{scope:null,can:()=>true},new URLSearchParams({performance:'loss'}));
    assert.equal(unavailable.total,0);
    // Transaction-only fixture. No request is sent and the Node test process owns these variables.
    Object.assign(process.env,{PRODUCT_EXTERNAL_READS:'enabled',PRODUCT_REPORT_TARGETS:'{}',PRODUCT_SEARCH_READ_TOKEN:'fixture'});
    await db.query(`INSERT INTO wearable_draft.product_search_observation(id,mapping,search)
      VALUES('sample-1',$1,$2)`,[reportMapping(),{current:{impressions:45,ctr:0},comparison:{clickChange:-1}}]);
    const find=async(performance,grant=true)=>(await searchProducts(db,{scope:null,can:()=>grant},
      new URLSearchParams({performance,impressions:'30',ctr:'1'}))).total;
    assert.equal(await find('loss'),1);
    assert.equal(await find('loss',false),0);
    assert.equal(await find('ctr'),1);
    assert.equal(await find('observed'),0);
    await db.query("UPDATE wearable_draft.product_search_observation SET checked_at=now()-interval '8 days' WHERE id='sample-1'");
    assert.equal(await find('ctr'),0);
  }finally{await db.query('ROLLBACK');db.release();await pool.end();}
});
