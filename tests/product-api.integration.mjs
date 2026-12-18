import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {randomBytes,randomUUID,createHash} from 'node:crypto';
import pg from 'pg';

test('private products require scoped staff, hide costs and serialize revisions', {timeout:150000}, async()=>{
  assert.equal(process.env.STACK_CI_TEST,'true');
  const database='wearable_product_ci';
  const pool=new pg.Pool({database,host:'127.0.0.1',user:'ci'});
  const {rows:[{product_id:id},{product_id:other}]}=await pool.query(
    'SELECT product_id FROM wearable_draft.product_identity WHERE legacy_key NOT LIKE $$private-draft-%$$ ORDER BY product_id');
  const secret=()=>randomBytes(32).toString('hex');
  const tokens=[secret(),secret(),secret()],reader=secret();
  const staff=tokens.map((token,i)=>({id:'staff-'+i,products:[id],
    digest:createHash('sha256').update(token).digest('hex'),
    grants:['read','content',...(i===2?['price']:[])]}));
  const server=spawn(process.execPath,['admin-server.mjs'],{env:{...process.env,ADMIN_MODE:'local',
    MEDUSA_INTERNAL_URL:'',MEDUSA_INTERNAL_READ_TOKEN:'',ADMIN_PORT:'0',ADMIN_READER_TOKEN:reader,PRODUCT_STAFF:JSON.stringify(staff),DRAFT_STORAGE:'postgres',
    DATABASE_URL:'postgres://ci@127.0.0.1:'+process.env.PGPORT+'/'+database}});
  try {
    const startup=await new Promise((resolve,reject)=>{
      let data='';
      server.stdout.on('data',chunk=>{
        data+=chunk;
        const match=data.match(/(http:\/\/127\.0\.0\.1:\d+)\s+Session token: ([a-f0-9]{64})/);
        if(match)resolve(match);
      });
      server.once('exit',()=>reject(Error('Admin startup failed')));
    });
    const [,base,editor]=startup;
    const url='/products/'+id;
    const call=(i,path=url,input,auth=editor)=>fetch(base+'/api/admin'+path,{
      headers:{authorization:'Bearer '+auth,'x-product-staff':tokens[i]||secret()},
      method:input?'PATCH':'GET',body:input?JSON.stringify(input):undefined});
    assert.equal((await call(-1)).status,403);
    assert.equal((await call(0,'/products/'+other)).status,403);
    const catalog=await (await call(0,'/catalog',null,reader)).json();
    assert.ok(catalog.rows.every(r=>!Object.hasOwn(r,'supplier_cost_cents')));
    // A prior connected test may have refreshed the five-minute native confidence cache.
    const offline=await (await call(0)).json();
    assert.equal(offline.inventory,null);
    const result=await (await call(0,'/products?q=OR5')).json();
    assert.equal(result.total,1);
    assert.equal(result.rows[0].stock,'unknown');
    assert.equal(result.rows[0].id,id);
    assert.equal((await (await call(0,'/products?stock=verified')).json()).total,0);
    const {revision}=await (await call(0)).json();
    const change=patch=>({revision,patch,reason:'local acceptance',operation:randomUUID()});
    const cost=change({cost:revision+1});
    assert.equal((await call(0,url,cost)).status,403);
    assert.equal((await call(2,url,cost,reader)).status,403);
    assert.equal((await call(2,url,cost)).status,200);
    assert.equal((await call(2,url,cost)).status,200);
    assert.equal((await call(2,url,{...cost,reason:'Different request'})).status,409);
    assert.equal((await (await call(0)).json()).fields.cost,undefined);
    assert.equal((await (await call(2)).json()).fields.cost,revision+1);
    const edits=[0,1].map(()=>({...change({description:randomUUID()}),revision:revision+1}));
    const responses=await Promise.all(edits.map((data,i)=>call(i,url,data)));
    assert.deepEqual(responses.map(r=>r.status).sort(),[200,409]);
    const winner=responses.findIndex(r=>r.status===200);
    const {rows}=await pool.query('SELECT * FROM wearable_draft.product_history WHERE operation=ANY($1::uuid[])',
      [edits.map(e=>e.operation)]);
    assert.equal(rows.length,1);
    if(process.env.PRODUCT_BROWSER==='true'){
      const {chromium}=await import('../storefront/node_modules/playwright-core/index.mjs');
      const browser=await chromium.launch({...(process.env.ADMIN_TEST_BROWSER?{executablePath:process.env.ADMIN_TEST_BROWSER}:{channel:process.platform==='win32'?'msedge':'chrome'})});
      try{
        const tab=await browser.newPage({viewport:{width:390,height:844}});
        tab.setDefaultTimeout(20000);
        await tab.goto(base+'/admin/products');
        await tab.fill('#token',editor);
        await tab.click('#connect');
        await tab.fill('#product-staff',tokens[0]);
        await tab.fill('#product-query [name=q]','OR5');
        await tab.click('#product-query button');
        await tab.waitForSelector('#product-rows tr');
        assert.match(await tab.textContent('#product-rows'),/unknown/);
        assert.ok(await tab.locator('#product-rows .mobile-column').first().isVisible());
        assert.ok(await tab.locator('#products .payment-scroll').evaluate(el=>el.scrollWidth<=el.clientWidth));
        await tab.fill('#product-query [name=q]','absent');
        await tab.click('#product-query button');
        await tab.getByText('0 matches',{exact:false}).waitFor();
        await tab.goBack();
        await tab.waitForSelector('#product-rows tr');
        assert.equal(await tab.inputValue('#product-query [name=q]'),'OR5');
        const listUrl=tab.url();
        await tab.getByRole('button',{name:'Duplicate',exact:true}).first().click();
        await tab.waitForSelector('#product-edit form');
        assert.equal(new URL(tab.url()).pathname,'/admin/products/'+id+'/duplicate');
        assert.equal(await tab.locator('#products').count(),0);
        await tab.getByRole('button',{name:'Close',exact:true}).click();
        assert.equal(tab.url(),listUrl);
        await tab.getByRole('button',{name:'Edit',exact:true}).first().click();
        await tab.waitForSelector('#product-edit form');
        assert.equal(new URL(tab.url()).pathname,'/admin/products/'+id+'/edit');
        await tab.reload();
        await tab.fill('#token',editor);
        await tab.click('#connect');
        await tab.waitForSelector('#product-staff');
        assert.equal(await tab.inputValue('#product-staff'),'');
        assert.equal(await tab.locator('#product-edit form').count(),0);
        await tab.fill('#product-staff',tokens[0]);
        await tab.getByRole('button',{name:'Load product'}).click();
        await tab.locator('#product-edit nav').getByText('Internal links',{exact:true}).press('Enter');
        await tab.keyboard.press('Tab');
        assert.equal(await tab.locator('#product-edit nav[aria-label=Breadcrumb] a').first().getAttribute('href'),'/admin/products?');
        await tab.locator('#product-edit nav').getByText('Variants',{exact:true}).click();
        assert.equal(await tab.locator('#product-edit').getByLabel('SKU',{exact:true}).count(),8);
        await tab.locator('#product-edit nav').getByText('Content',{exact:true}).click();
        const description='Updated '+randomUUID();
        await tab.fill('#product-edit [name=description]',description);
        await tab.getByLabel('Reason for change',{exact:true}).first().fill('Browser check');
        const latest=await (await call(0)).json();
        assert.equal((await call(1,url,{...change({description:'Concurrent '+randomUUID()}),revision:latest.revision})).status,200);
        await tab.locator('#screen-actions').getByText('Save draft').click();
        const keep=tab.getByLabel('Keep my description',{exact:false});
        await keep.waitFor();
        assert.equal(await keep.isChecked(),false);
        await keep.check();
        await tab.getByRole('button',{name:'Apply checked fields to this revision'}).click();
        await tab.waitForSelector('#product-edit form',{state:'detached'});
        assert.equal((await (await call(0)).json()).fields.description,description);
        assert.equal(new URL(tab.url()).pathname,'/admin/products');
        await tab.click('#menu');
        await tab.click('#discover-link');
        await tab.waitForSelector('#discoverability article');
        assert.equal(await tab.locator('#discoverability article').count(),1);
        assert.match(await tab.locator('#discoverability').innerText(),/Keyword mapping/);
        await tab.locator('#discoverability select').selectOption('blocker');
        assert.equal(await tab.locator('#discoverability article').count(),1);
        await tab.locator('#discoverability article button').first().click();
        await tab.waitForSelector('#product-edit form');
        await tab.getByRole('button',{name:'Close',exact:true}).click();
        assert.equal(new URL(tab.url()).pathname,'/admin/seo');
      }finally{await browser.close();}
    }
    assert.equal(rows[0].actor,staff[winner].id);
    assert.deepEqual(rows[0].changed,['description']);
    assert.equal(rows[0].before_state.revision,revision+1);
    assert.equal(rows[0].after_state.fields.description,edits[winner].patch.description);
  } finally {
    if(server.exitCode===null){server.kill();await once(server,'exit');}
    await pool.end();
  }
});
