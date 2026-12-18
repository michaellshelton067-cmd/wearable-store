import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {randomBytes,randomUUID} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';
import {createRequire} from 'node:module';
import pg from 'pg';
import {openPostgresDrafts} from '../src/postgres-drafts.mjs';

const sharp=createRequire(new URL('../providers/payload/package.json',import.meta.url))('sharp');
const random=()=>randomBytes(32).toString('hex');
const children=[];
async function start(cwd,args,env,url){
  const child=spawn(process.execPath,args,{cwd,env:{...process.env,...env,NODE_ENV:'production'},stdio:'ignore'});
  children.push(child);
  for(let i=0;i<(process.platform==='win32'?600:200);i++){
    assert.equal(child.exitCode,null,'Server exited '+cwd);
    if(await fetch(url).then(r=>r.ok).catch(()=>false))return;
    await delay(1000);
  }
  throw Error('Timeout '+cwd);
}
test('private revision survives a lost Payload acknowledgement and activates once',{timeout:process.platform==='win32'?900000:400000},async()=>{
  const db=new URL(process.env.DATABASE_URL);
  assert.equal(process.env.STACK_CI_TEST,'true');assert.equal(db.hostname,'127.0.0.1');
  assert.equal(db.username,'ci');assert.equal(db.pathname,'/wearable_medusa');
  const med=new pg.Client({connectionString:db.href});
  await med.connect();
  assert.equal((await med.query("SELECT 1 FROM pg_database WHERE datname='wearable_medusa_preprod05'")).rowCount,1);
  db.pathname='/wearable_payload';
  const cms=new pg.Client({connectionString:db.href});await cms.connect();
  const cmsURL=db.href;
  db.pathname='/wearable_product_ci';
  const pool=new pg.Pool({connectionString:db.href});
  const stores=await openPostgresDrafts(db.href);
  Object.assign(process.env,{MEDUSA_INTERNAL_URL:'http://127.0.0.1:9095',MEDUSA_INTERNAL_READ_TOKEN:random(),
    MEDUSA_PRODUCT_DRAFT_TOKEN:random(),PRODUCT_ASSET_TOKEN:random(),PAYLOAD_INTERNAL_URL:'http://127.0.0.1:3096',
    PRIVATE_PRODUCT_ORIGIN:'https://store.internal'});
  try{
    await Promise.all([
      start('providers/medusa/.medusa/server',['../../node_modules/@medusajs/cli/cli.js','start','--host','127.0.0.1'],
        {PORT:'9095'},process.env.MEDUSA_INTERNAL_URL+'/health'),
      start('providers/payload',['node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','3096'],
        {DATABASE_URL:cmsURL},process.env.PAYLOAD_INTERNAL_URL+'/api/healthz')
    ]);
    const actor={id:'writer',scope:null,can:()=>true},approver={...actor,id:'approver'};
    const store=stores.products;
    const {id}=(await store.list(actor,new URLSearchParams({q:'OR5-BLACK'}))).rows[0];
    const prior=await store.read(id,actor);
    const bytes=await sharp({create:{width:400,height:400,channels:3,background:{r:33,g:35,b:40}}}).png().toBuffer();
    const {asset}=await store.assets(id,actor,{action:'upload',filename:'swatch.png',rights:'Local generated swatch',bytes:bytes.toString('base64')});
    await store.assets(id,approver,{action:'approve',asset});
    const slug='black-'+randomUUID();
    const saved=await store.save(id,actor,{revision:prior.revision,operation:randomUUID(),reason:'Private acceptance',patch:{
      slug,specs:'## Finish details\nBlack & polished',name:'Black finish',category:'Rings',summary:'Private black finish & size preview',topic:'ring',intent:'transactional',
      gallery:[{asset,role:'primary',alt:'Black finish colour sample'}]}});
    const input={action:'submit',operation:randomUUID(),revision:saved.revision,reason:'Review private fixture'};
    const read=await store.read(id,actor);
    assert.deepEqual(read.readiness.flatMap(r=>r.issues.filter(i=>i.severity==='blocker')),[]);
    const warning=read.readiness[0].issues.find(i=>i.severity==='warning');
    assert.ok(warning);
    const exception={...input,operation:randomUUID(),action:'exception',locale:'en',field:warning.field};
    assert.equal((await store.releases.transition(id,approver,exception)).state,'acknowledged');
    await assert.rejects(store.releases.transition(id,approver,{...exception,field:'unknown'}),/Only editorial/);
    await store.releases.transition(id,actor,input);
    input.action='approve';
    await assert.rejects(store.releases.transition(id,actor,input),/access/);
    const real=globalThis.fetch;
    globalThis.fetch=async(url,options)=>{
      const response=await real(url,options);
      if(options?.body&&JSON.parse(options.body).action==='activate'&&response.ok){
        await response.text();throw Error('Lost acknowledgement');
      }
      return response;
    };
    let interrupted;
    try{interrupted=await store.releases.transition(id,approver,input);}
    finally{globalThis.fetch=real;}
    assert.equal(interrupted.state,'retry',interrupted.fault);
    assert.match(interrupted.fault,/Payload/);
    const active=async()=> (await pool.query("SELECT * FROM wearable_draft.product_release WHERE id=$1 AND state='active'",[id])).rows;
    assert.ok(!(await active()).some(r=>r.revision===input.revision));
    const restarted=await openPostgresDrafts(db.href);
    try{
      input.action='retry';
      assert.equal((await restarted.products.releases.transition(id,approver,input)).state,'active');
      assert.equal((await restarted.products.releases.transition(id,approver,input)).attempts,2);
    }finally{await restarted.close();}
    await assert.rejects(store.category(approver,{category:'Rings',archived:true,revision:0,
      operation:randomUUID(),reason:'Active reference'}),/Reassign active/);
    const rows=await active();assert.equal(rows.length,1);assert.equal(rows[0].revision,input.revision);
    const record=(await cms.query('SELECT * FROM product_records WHERE identity=$1',[rows[0].snapshot.identity])).rows;
    assert.equal(record.length,1);assert.equal(record[0].actor,approver.id);
    const product=(await med.query('SELECT metadata,status FROM product WHERE id=$1',[id])).rows[0];
    assert.equal(product.status,'draft');assert.equal(product.metadata.private_operation,input.operation);
    assert.equal(JSON.stringify(rows[0].snapshot).includes('rights'),false);
    if(process.env.PRODUCT_SSR==='true'){
      const tea=(await store.list(actor,new URLSearchParams({q:'LEAF-50g'}))).rows[0];
      if(tea){
        const draft=await store.read(tea.id,actor);
        const {rows:matrix}=await pool.query('SELECT variant_id AS id,sku FROM wearable_draft.variant_identity WHERE product_id=$1',[tea.id]);
        const media=await store.assets(tea.id,actor,{action:'upload',filename:'tea.png',rights:'Generated test swatch',bytes:bytes.toString('base64')});
        await store.assets(tea.id,approver,{action:'approve',asset:media.asset});
        const next=await store.save(tea.id,actor,{revision:draft.revision,reason:'Second family',operation:randomUUID(),patch:{
          name:'Mountain tea',slug:'mountain-tea',category:'Tea',collections:'Tea',categoryIntro:'Compare leaf weights for loose tea.',summary:'Loose leaf tea by weight',
          description:'Sample '+randomUUID(),topic:'tea',intent:'transactional',
          variants:matrix.map(v=>({...v,options:{Weight:v.sku.slice(5)}})),
          gallery:[{asset:media.asset,role:'primary',alt:'Dark colour sample'}]}});
        const stock=(await store.read(tea.id,actor)).inventory.items[0];
        const level=stock.locations[0];
        const adjustment={operation:randomUUID(),variant:stock.id,location:level.location,before:level.stocked,
          reserved:level.reserved,after:level.stocked+1,revision:next.revision,reason:'Count fixture'};
        const denied={...actor,can:()=>false};
        await assert.rejects(store.adjust(tea.id,denied,adjustment),/access/);
        assert.equal((await store.adjust(tea.id,actor,adjustment)).state,'confirmed');
        assert.equal((await store.adjust(tea.id,actor,adjustment)).state,'confirmed');
        await assert.rejects(store.adjust(tea.id,actor,{...adjustment,operation:randomUUID()}),/counts changed/);
        assert.equal((await store.adjust(tea.id,actor,{...adjustment,operation:randomUUID(),
          before:adjustment.after,after:adjustment.before,reason:'Restore fixture'})).state,'confirmed');
        const submission={operation:randomUUID(),action:'submit',reason:'Second family',revision:next.revision};
        const report=await store.read(tea.id,actor);
        assert.deepEqual(report.readiness[0].issues.filter(i=>i.severity==='blocker'),[]);
        await store.releases.transition(tea.id,actor,submission);
        const scheduled=await store.releases.transition(tea.id,approver,{...submission,action:'approve',
          due:new Date(Date.now()+60000).toISOString()});
        assert.equal(scheduled.state,'scheduled');
        await assert.rejects(store.save(tea.id,actor,{revision:next.revision,operation:randomUUID(),
          reason:'Pending schedule',patch:{name:'Disallowed'}}),/Reconcile scheduled/);
        // Advance only this disposable job's due time, never the machine clock.
        await pool.query("UPDATE wearable_draft.product_release SET due=now() WHERE operation=$1 AND state='scheduled'",[submission.operation]);
        await Promise.all([store.releases.tick(),store.releases.tick()]);
        const activation=await pool.query('SELECT state,attempts FROM wearable_draft.product_release WHERE operation=$1',[submission.operation]);
        assert.deepEqual(activation.rows,[{state:'active',attempts:1}]);
      }
      const {verifyRender}=await import('./product-render.mjs');
      await store.save(id,actor,{revision:input.revision,operation:randomUUID(),reason:'Unapproved change',
        patch:{specs:'Private unapproved copy'}});
      await verifyRender(start,db,rows[0].snapshot,pool,children);
    }
  }finally{
    for(const child of children.reverse())child.kill();
    await Promise.all([stores.close(),med.end(),cms.end(),pool.end()]);
  }
});
