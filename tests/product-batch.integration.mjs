import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import pg from 'pg';
import {initializeDraftSchema,transaction} from '../src/postgres-drafts.mjs';
import {productWorkspace} from '../src/product-workspace.mjs';
import {publishedProduct} from '../src/product-publication.mjs';
import {csvRows,csvText} from '../src/product-csv.mjs';

test('1000 mapped CSV edits, preview, export controls and atomic replay',async t=>{
  assert.equal(process.env.STACK_CI_TEST,'true');
  const pool=new pg.Pool({host:'127.0.0.1',user:'ci',database:'wearable_product_ci'});
  await initializeDraftSchema(pool);
  const client=await pool.connect();
  try{
    await client.query('BEGIN');
    await client.query(`INSERT INTO wearable_draft.product_identity(product_id,legacy_key)
      SELECT 'prod_batch'||n,'batch-'||n FROM generate_series(1,1000)n`);
    const store=productWorkspace(client,(c,fn)=>fn(c));
    const actor={id:'batch',scope:null,can:g=>g==='seo'};
    const unknown='/en/products/unregistered-'+randomUUID();
    const count=async()=>Number((await client.query("SELECT hits FROM wearable_draft.product_route_failure WHERE route='' AND status=404")).rows[0]?.hits||0);
    const initial=await count();
    assert.equal(await publishedProduct(client,unknown),null);
    assert.equal(await count(),initial+1);
    assert.equal((await client.query('SELECT 1 FROM wearable_draft.product_route_failure WHERE route=$1',[unknown])).rowCount,0);
    assert.deepEqual((await store.seo({...actor,scope:['prod_batch1']})).failures,[]);
    assert.ok((await store.seo(actor)).failures.some(r=>r.status===404&&r.path===null));
    const decision={category:'Private category',archived:true,revision:0,operation:randomUUID(),reason:'Retire'};
    await client.query("INSERT INTO wearable_draft.product_proposal(id,fields) VALUES('prod_batch1000',jsonb_build_object('category',$1::text))",[decision.category]);
    const approver={...actor,can:()=>true};
    await assert.rejects(store.category(actor,decision),/access/);
    await assert.rejects(store.category({...approver,scope:['prod_batch1000']},decision),/access/);
    assert.equal((await store.category(approver,decision)).revision,1);
    assert.equal((await store.category(approver,decision)).revision,1);
    await assert.rejects(store.category(approver,{...decision,operation:randomUUID()}),/changed/);
    assert.equal((await store.category(approver,{...decision,revision:1,archived:false,operation:randomUUID()})).revision,2);
    const rows=Array.from({length:1000},(_,i)=>'prod_batch'+(i+1)+',0,"Green, tea '+i+'"');
    const input={operation:randomUUID(),reason:'Tea batch',csv:['id,revision,Headline',...rows].join('\n'),mapping:{Headline:'title'}};
    const call=(action,patch={})=>store.batch(actor,{...input,action,...patch});
    assert.equal((await call('preview')).diff.length,1000);
    await assert.rejects(call('export'),/access/);
    for(const csv of ['id,revision,title\nprod_batch1,0,=TEST','id,revision,title\nprod_batch1,1,test',
      'id,revision,title\n'+rows[0]+'\n'+rows[0]]){
      assert.ok((await call('preview',{csv})).errors.length);
    }
    const start=performance.now();
    const applied=await call('apply');
    assert.equal(applied.applied,1000);
    t.diagnostic('1000 transactional CSV edits in '+Math.round(performance.now()-start)+' ms');
    assert.deepEqual(await call('apply'),applied);
    assert.equal((await client.query("SELECT count(*) FROM wearable_draft.product_history WHERE actor='batch'")).rows[0].count,'1000');
    const exported=await store.batch({...actor,can:()=>true},{action:'export',rows:[{id:'prod_batch1',revision:1}]});
    assert.equal(csvRows(exported.csv)[0].patch.title,'Green, tea 0');
    assert.match(csvText([{name:'=Test'}]),/'=Test/);
  }finally{await client.query('ROLLBACK');client.release();await pool.end();}
});
