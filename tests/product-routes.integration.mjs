import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import pg from 'pg';
import {initializeDraftSchema,transaction} from '../src/postgres-drafts.mjs';
import {productWorkspace} from '../src/product-workspace.mjs';
import {routePath} from '../src/product-routes.mjs';

test('handle race, reserved names, forward-only redirect lookup and restoration',async()=>{
  assert.equal(process.env.STACK_CI_TEST,'true');
  const pool=new pg.Pool({host:'127.0.0.1',database:'wearable_product_ci',user:'ci'});
  const actor={id:'route-check',scope:null,can:()=>true};
  try{
    await initializeDraftSchema(pool);
    const store=productWorkspace(pool,transaction);
    const {rows}=await pool.query(`SELECT product_id FROM wearable_draft.product_identity
      WHERE legacy_key IN ('gold','silver') ORDER BY legacy_key`);
    const preset={name:'Tea '+randomUUID(),kind:'template',settings:{category:'Tea',type:'Loose leaf'},version:0};
    assert.equal((await store.presets(actor,preset)).version,1);
    await assert.rejects(store.presets(actor,preset),/changed/);
    assert.equal((await store.presets(actor,{...preset,version:1})).version,2);
    await assert.rejects(store.presets(actor,{...preset,settings:{cost:100}}),/reusable/);
    assert.ok(!(await store.presets({...actor,id:'other'})).some(p=>p.name===preset.name));
    const products=await Promise.all(rows.map(r=>store.read(r.product_id,actor)));
    const save=(p,slug)=>store.save(p.id,actor,{revision:p.revision,reason:'URL acceptance',patch:{slug},operation:randomUUID()});
    const first='tea-'+randomUUID(),second='second-'+randomUUID();
    const results=await Promise.allSettled(products.map(p=>save(p,first)));
    assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
    const winner=results.find(r=>r.status==='fulfilled').value;
    await assert.rejects(save(winner,'admin'),/Reserved/);
    const next=await save(winner,second);
    const restored=await save(next,first);
    const {routes}=await store.read(restored.id,actor);
    const pages=routes.filter(r=>r.locale==='en');
    assert.equal(pages.filter(r=>!r.redirect).length,1);
    assert.ok(pages.some(r=>r.path.startsWith('/oura-ring-5/')));
    assert.ok(pages.some(r=>r.path===routePath(second,'en')));
    for(const r of pages.filter(r=>r.redirect)){
      assert.notEqual(r.path,r.redirect);
      assert.equal(r.redirect,routePath(first,'en'));
    }
    assert.equal(routePath('../a','en'),null);
    const current=await store.read(restored.id,actor);
    const report=current.readiness[0];
    const warning=report.issues.find(i=>i.severity==='warning'&&!report.issues.some(j=>j.field===i.field&&j.severity==='blocker'));
    const acknowledge=field=>store.releases.transition(current.id,actor,{action:'exception',locale:'en',field,operation:randomUUID(),
      revision:current.revision,reason:'Editorial review test'});
    assert.equal((await acknowledge(warning.field)).state,'acknowledged');
    await assert.rejects(acknowledge(report.issues.find(i=>i.severity==='blocker').field),/Only editorial/);
  }finally{await pool.end();}
});
