import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {setTimeout as delay} from 'node:timers/promises';
import {randomUUID,randomBytes} from 'node:crypto';
import pg from 'pg';
import {projectDraftCatalog} from '../src/catalog-projection.mjs';
import {applyPrivatePrices,validateProjection} from '../storefront/lib/private-catalog.mjs';
import {quote} from '../storefront/lib/catalog.mjs';
import {openPostgresDrafts} from '../src/postgres-drafts.mjs';

test('Medusa native drafts are private and retry safe',{timeout:process.platform==='win32'?720000:300000},async()=>{
  const db=new URL(process.env.DATABASE_URL);
  assert.equal(process.env.STACK_CI_TEST,'true');
  assert.equal(db.hostname,'127.0.0.1');
  assert.equal(db.username,'ci');
  assert.equal(db.pathname,'/wearable_medusa');
  assert.equal(new URL(process.env.REDIS_URL).hostname,'127.0.0.1');
  const client=new pg.Client({connectionString:db.href});
  await client.connect();
  assert.equal((await client.query("SELECT 1 FROM pg_database WHERE datname='wearable_medusa_preprod05'")).rowCount,1);
  db.pathname='/wearable_product_ci';
  const stores=await openPostgresDrafts(db.href);
  process.env.MEDUSA_INTERNAL_URL='http://127.0.0.1:9095';
  process.env.MEDUSA_INTERNAL_READ_TOKEN=randomBytes(32).toString('hex');
  process.env.MEDUSA_PRODUCT_DRAFT_TOKEN=randomBytes(32).toString('hex');
  const server=spawn(process.execPath,['../../node_modules/@medusajs/cli/cli.js','start','--host','127.0.0.1'],{
    cwd:'providers/medusa/.medusa/server',env:{...process.env,NODE_ENV:'production',PORT:'9095'},stdio:'ignore'});
  try{
    for(let i=0;i<(process.platform==='win32'?600:200);i++){
      assert.equal(server.exitCode,null);
      if(await fetch(process.env.MEDUSA_INTERNAL_URL+'/health').then(r=>r.ok).catch(()=>false))break;
      await delay(1000);
    }
    const response=await fetch(process.env.MEDUSA_INTERNAL_URL+'/internal/product-drafts',{method:'POST'});
    assert.equal(response.status,403);
    const actor={id:'test',can:()=>true,scope:null};
    const projection=projectDraftCatalog(await stores.db.list());
    const privatePrices=validateProjection(projection);
    const mapped=await stores.products.list(actor,new URLSearchParams({q:'OR5-'}));
    let compared=0,drift=0;
    for(const record of mapped.rows){
      const product=await stores.products.read(record.id,actor);
      assert.ok(product.inventory,'Native inventory missing');
      assert.equal(product.inventory.items.length,8);
      assert.ok(product.inventory.items.every(v=>v.available===0&&v.locations.length===1));
      assert.ok(product.inventory.history.length);
      assert.ok(product.pricing,'Native pricing missing');
      for(const variant of product.fields.variants){
        const line=projection.variants.find(r=>r.sku===variant.sku);
        const result=applyPrivatePrices(quote([{id:line.id,size:line.size,qty:1}]),privatePrices);
        assert.equal(result.draft_subtotal_cents,line.draft_price_cents??line.reference_price_cents);
        const base=product.pricing.prices.find(p=>p.id===variant.id&&p.currency==='USD'&&!p.list&&!p.region);
        assert.ok(base&&Number.isSafeInteger(base.amount));
        if(base.amount!==result.draft_subtotal_cents)drift++;
        compared++;
      }
    }
    assert.equal(compared,48);
    assert.equal(drift,0,'Run product-parity-ci on the disposable copy first');
    console.log('Native versus private quote discrepancies',drift);
    const input={operation:randomUUID(),reason:'Integration test',revision:0,patch:{
      name:'Loose tea',slug:'loose-tea-'+randomUUID(),topic:'tea',intent:'transactional',cost:123,
      description:'Loose leaf tea',variants:['100g','250g'].map(size=>({sku:'TEA-'+randomUUID(),options:{Size:size}})),attributes:'Organic|boolean|false'}};
    const [one,retry]=await Promise.all([stores.products.create(actor,input),stores.products.create(actor,input)]);
    assert.equal(one.id,retry.id);
    assert.equal(one.fields.variants.length,2);
    const [first,second]=one.fields.variants;
    assert.ok(first.id.startsWith('variant_'));
    const edit=variants=>stores.products.save(one.id,actor,{revision:1,patch:{variants},operation:randomUUID(),reason:'size change'});
    await assert.rejects(edit([first]),/Retire/);
    await assert.rejects(edit([first,{...second,options:first.options}]),/Invalid/);
    await assert.rejects(edit([first,{...second,gtin:'4006381333932'}]),/Invalid/);
    const updated=await edit([{...first,options:{Size:'125g'}},{...second,retired:true}]);
    assert.equal(updated.fields.variants[0].id,first.id);
    assert.equal(updated.fields.variants[1].retired,true);
    const copy=await stores.products.create(actor,{source:one.id,sourceRevision:2,patch:{name:'More tea'},
      reason:'Duplicate',operation:randomUUID(),revision:0});
    assert.notEqual(one.id,copy.id);
    assert.equal(copy.fields.cost,undefined);
    assert.equal(copy.fields.slug,undefined);
    assert.equal(copy.fields.description,input.patch.description);
    const updatePrice=()=>stores.products.save(one.id,actor,{revision:2,operation:randomUUID(),reason:'Price review',
      patch:{prices:[{id:first.id,currency:'USD',amount:1200,compare:1500,cost:700}]}});
    const priced=await updatePrice();
    assert.equal(priced.fields.prices[0].amount,1200);
    await assert.rejects(updatePrice(),/Revision conflict/);
    const extra={sku:'TEA-'+randomUUID(),options:{Size:'500g'},width:100,weight:500};
    const expanded=await stores.products.save(one.id,actor,{revision:3,operation:randomUUID(),reason:'Expand',
      patch:{variants:[...priced.fields.variants,extra]}});
    assert.ok(expanded.fields.variants[2].id.startsWith('variant_'));
    const start=new Date(Date.now()+86400000).toISOString(),end=new Date(Date.now()+172800000).toISOString();
    const offer={revision:4,operation:randomUUID(),reason:'Seasonal',patch:{promotion:{variant:first.id,amount:900,start,end}}};
    const promoted=await stores.products.save(one.id,actor,offer);
    assert.equal((await stores.products.save(one.id,actor,offer)).fields.priceList,promoted.fields.priceList);
    await assert.rejects(stores.products.save(one.id,actor,{...offer,reason:'Changed'}),/Operation conflict/);
    const lists=await client.query('SELECT id,status FROM price_list WHERE title=$1',['Private '+offer.operation]);
    assert.deepEqual(lists.rows,[{id:promoted.fields.priceList,status:'draft'}]);
    const archived=await stores.products.save(one.id,actor,{revision:5,action:'archive',operation:randomUUID(),reason:'Retire'});
    assert.equal(archived.status,'archived');
    const {rows}=await client.query(`SELECT p.id,p.status FROM product p
      LEFT JOIN product_sales_channel s ON s.product_id=p.id
      WHERE p.id=ANY($1) AND s.sales_channel_id IS NULL`,[[one.id,copy.id]]);
    assert.equal(rows.length,2);
    assert.ok(rows.every(r=>r.status==='draft'));
  }finally{server.kill();await stores.close();await client.end();}
});
