import test from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import {spawn} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';
import {createRequire} from 'node:module';
const sharp=createRequire(new URL('../providers/payload/package.json',import.meta.url))('sharp');
import {openPostgresDrafts} from '../src/postgres-drafts.mjs';

test('Payload originals and rights stay private through assignment, replacement and restore',{timeout:180000},async()=>{
  const db=new URL(process.env.DATABASE_URL);
  assert.equal(db.hostname,'127.0.0.1');
  assert.equal(db.pathname,'/wearable_payload');
  assert.equal(process.env.STACK_CI_TEST,'true');
  const client=new pg.Client({connectionString:db.href});
  await client.connect();
  db.pathname='/wearable_product_ci';
  const stores=await openPostgresDrafts(db.href);
  process.env.PRODUCT_ASSET_TOKEN=randomBytes(32).toString('hex');\n  process.env.PRODUCT_ASSET_IDENTITY_SECRET=randomBytes(32).toString('hex');
  process.env.PAYLOAD_INTERNAL_URL='http://127.0.0.1:3096';
  const server=spawn(process.execPath,['node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','3096'],
    {cwd:'providers/payload',env:{...process.env,NODE_ENV:'production'},stdio:'ignore'});
  try{
    const base=process.env.PAYLOAD_INTERNAL_URL;
    for(let i=0;i<100;i++){
      assert.equal(server.exitCode,null);
      if(await fetch(base+'/api/healthz').then(r=>r.ok).catch(()=>false))break;
      await delay(1000);
    }
    assert.equal((await fetch(base+'/api/product-assets',{method:'POST'})).status,403);
    const author={id:'author',can:()=>true,scope:null},reviewer={...author,id:'reviewer'};
    const {id}= (await stores.products.list(author,new URLSearchParams({q:'OR5-GOLD'}))).rows[0];
    const {revision}=await stores.products.read(id,author);
    const assets=(input,actor=author)=>stores.products.assets(id,actor,input);
    const {randomUUID}=await import('node:crypto');
    const assign=(asset,version)=>stores.products.save(id,author,{revision:version,reason:'Asset review',operation:randomUUID(),
      patch:{gallery:[{asset,alt:'Local test rectangle',role:'primary'}]}});
    const created=[];
    for(let i=0;i<2;i++){
      const [r,g,b]=randomBytes(3);
      const image=await sharp({create:{width:520,height:420,channels:3,background:{r,g,b}}}).withMetadata().png().toBuffer();
      const upload={action:'upload',filename:'test.png',rights:'Disposable generated rectangle',bytes:image.toString('base64')};
      const {asset}=await assets(upload);
      created.push(asset);
      const review=await assets({action:'thumbnail',asset},reviewer);
      assert.deepEqual(Object.keys(review),['thumbnail']);
      const thumbnail=await sharp(Buffer.from(review.thumbnail,'base64')).metadata();
      assert.equal(thumbnail.format,'webp');
      assert.equal(thumbnail.width,400);
      assert.equal((await assets(upload)).duplicate,true);
      await assert.rejects(assets({action:'approve',asset}));
      await assert.rejects(assign(asset,revision+i),/approval/);
      await assets({action:'approve',asset},reviewer);
      const result=await assign(asset,revision+i);
      assert.equal(result.fields.gallery[0].asset,asset);
      const reader={id:'reader',can:g=>g==='read',scope:[id]};
      assert.deepEqual(await stores.products.cover(id,reader),review);
      await assert.rejects(stores.products.cover(id,{...reader,scope:[]}),/access/);
      const {rows:[{record}]}=await client.query('SELECT record FROM product_records WHERE identity=$1',[asset]);
      assert.equal(Object.keys(record.files).length,4);
      for(const file of Object.values(record.files)){
        const meta=await sharp(Buffer.from(file,'base64')).metadata();
        assert.equal(meta.exif,undefined);
        assert.equal(meta.height,meta.width);
      }
    }
    const restored=await assign(created[0],revision+2);
    assert.equal(restored.fields.gallery[0].asset,created[0]);
    const translate=content=>stores.products.save(id,author,{revision:revision+3,operation:randomUUID(),
      reason:'Language test',patch:{translation:{locale:'de',content}}});
    await assert.rejects(translate({related:id}),/Unavailable related/);
    await assert.rejects(translate({description:'### Missing heading'}),/Invalid/);
    await assert.rejects(translate({name:'<iframe>'}),/Invalid/);
    const localized=await translate({name:'Gold',description:'## Material',specs:''});
    const language=localized.fields.translations.de;
    assert.equal(language.content.specs,'');
    assert.equal(language.content.compatibility,undefined);
    const editorial=await client.query('SELECT product,record FROM product_records WHERE identity=$1',[language.identity]);
    assert.equal(editorial.rows[0].product,id);
    assert.equal(editorial.rows[0].record.locale,'de');
    assert.deepEqual(editorial.rows[0].record.content,language.content);
    const result=await assets({action:'list'});
    assert.ok(!JSON.stringify(result).includes('original'));
    const direct=await fetch(base+'/api/product-records');
    assert.ok(!direct.ok||!(await direct.json()).docs.length);
  }finally{server.kill();await stores.close();await client.end();}
});
