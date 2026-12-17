// Run from repository root. Only a temporary SQLite admin is started.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {once} from 'node:events';
import {chromium} from '../storefront/node_modules/playwright-core/index.mjs';

const dir=mkdtempSync(join(tmpdir(),'roger-admin-'));
const reader=randomBytes(32).toString('hex');
const child=spawn(process.execPath,['admin-server.mjs'],{
  env:{ADMIN_PORT:'0',ADMIN_MODE:'local',DRAFT_DB:join(dir,'admin.sqlite'),ADMIN_READER_TOKEN:reader},
  stdio:['ignore','pipe','ignore']
});
let browser;
try{
  const [origin,token]=await new Promise((resolve,reject)=>{
    let output='';
    child.once('error',reject);
    child.once('exit',()=>reject(Error('Local admin failed to start')));
    child.stdout.on('data',data=>{
      output+=data;
      const match=output.match(/Private admin: (http:\/\/127\.0\.0\.1:\d+)\nSession token: ([a-f0-9]{64})/);
      if(match)resolve(match.slice(1));
    });
  });
  const executablePath=process.env.ADMIN_TEST_BROWSER;
  browser=await chromium.launch(executablePath?{executablePath}:{channel:'chrome'});
  const page=await browser.newPage({viewport:{width:1420,height:940}});
  page.setDefaultTimeout(12000);
  const requests=[],errors=[];
  page.on('request',r=>requests.push(new URL(r.url()).pathname));
  page.on('pageerror',error=>errors.push(error.name));
  const axe=readFileSync(new URL('../storefront/node_modules/axe-core/axe.min.js',import.meta.url),'utf8');
  async function scan(){
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await page.evaluate(axe);
    const issues=await page.evaluate(async()=>{
      const result=await window.axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']}});
      return result.violations.map(v=>v.id);
    });
    assert.deepEqual(issues,[]);
  }
  const portLabel='Local server · Port '+new URL(origin).port;
  const plain=await browser.newPage({javaScriptEnabled:false});
  await plain.goto(origin+'/admin/products');
  assert.equal(await plain.locator('#products,#orders,#overview,#payments,#editor').count(),0);
  await plain.close();
  await page.goto(origin+'/admin');
  assert.equal(await page.textContent('#login .local-port'),portLabel);
  assert.equal((await page.textContent('.wordmark')).trim(),'rogercms');
  assert.equal(await page.textContent('.eyebrow'),'Rogercms.com');
  await scan();
  await page.fill('#token','invalid');
  await page.click('#connect');
  await page.getByText('Could not connect.',{exact:false}).waitFor();
  assert.equal(await page.isVisible('#workspace'),false);
  await page.fill('#token',token);
  await page.press('#token','Enter');
  await page.waitForSelector('#integration-status .integration');
  assert.equal(await page.inputValue('#token'),'');
  assert.equal(await page.locator('#stats .stat').count(),5);
  await scan();
  async function screen(id,path){
    await page.waitForURL(url=>url.pathname===path);
    await page.waitForSelector('#page-slot > #'+id);
    assert.equal(await page.locator('#page-slot > *').count(),1);
    assert.equal(await page.locator('#sidebar a[aria-current=page]').count(),1);
    assert.equal(await page.locator('#screen-error').textContent(),'');
    assert.equal(await page.title(),await page.textContent('#screen-title')+' · rogercms');
    assert.equal(await page.locator('#admin-screens').count(),0);
    assert.equal(await page.textContent('#sidebar .local-port'),portLabel);
    assert.equal(await page.locator('main h1:visible').count(),1);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),id);
  }
  await screen('overview','/admin');
  assert.equal(await page.locator('#products,#orders,#payments,#editor').count(),0);
  assert.ok(!requests.some(p=>/\/(orders|payments|audit|editorial)/.test(p)));
  await page.click('#products-link');
  await screen('products','/admin/products');
  assert.equal(await page.locator('#overview,#orders,#catalog,#product-edit,#discoverability').count(),0);
  await page.waitForSelector('#product-staff');
  assert.ok(await page.isHidden('#product-filters [name=category]'));
  await scan();
  await page.click('#product-new');
  await screen('product-editor','/admin/products/new');
  assert.equal(await page.locator('#products,#product-rows').count(),0);
  await scan();
  await page.fill('#product-edit [name=name]','Temporary draft');
  page.once('dialog',d=>d.dismiss());
  await page.click('#sidebar a[href="/admin/orders"]');
  await screen('product-editor','/admin/products/new');
  assert.equal(await page.inputValue('#product-edit [name=name]'),'Temporary draft');
  page.once('dialog',d=>d.dismiss());
  await page.goBack();
  await screen('product-editor','/admin/products/new');
  page.once('dialog',d=>d.accept());
  await page.goBack();
  await screen('products','/admin/products');
  await page.goForward();
  await screen('product-editor','/admin/products/new');
  await page.getByRole('button',{name:'Close',exact:true}).click();
  await screen('products','/admin/products');
  const routes={orders:'orders',payments:'payments',media:'media',editorial:'editorial',discoverability:'seo',
    'seo-readiness':'seo/readiness',catalog:'variants',editor:'variants/edit',inventory:'inventory',margin:'margins',audit:'history'};
  for(const [id,slug] of Object.entries(routes)){
    const path='/admin/'+slug;
    await page.click('#sidebar a[href="'+path+'"]');
    await screen(id,path);
    assert.equal(await page.locator('#overview,#product-rows,#product-edit').count(),0);
    assert.equal(await page.getAttribute('#sidebar a[aria-current=page]','href'),path);
    if(id==='orders'){
      await page.waitForFunction(()=>!!document.getElementById('orders-status').textContent);
      assert.ok(!requests.some(p=>p.includes('/payments')));
      await scan();
    }
    if(id==='payments'){
      await page.click('#payment-pages a[href$="/transactions"]');
      assert.ok(await page.isVisible('#transaction-search'));
      assert.ok(await page.isHidden('#gateway-nav'));
      await page.click('#payment-pages a[href$="/ledger"]');
      assert.ok(await page.isHidden('#transaction-search'));
      assert.ok(await page.isVisible('#ledger-refresh'));
      await page.goBack();
      await page.waitForSelector('#transaction-search');
    }
  }
  await page.reload();
  await page.waitForSelector('#login');
  assert.ok(await page.isHidden('#workspace'));
  assert.equal(await page.inputValue('#token'),'');
  await page.fill('#token',token);
  await page.press('#token','Enter');
  await screen('audit','/admin/history');
  await page.keyboard.press('Control+k');
  await page.fill('#quick-find','OR5-GOLD-6');
  await page.click('#quick-results button');
  await screen('editor','/admin/variants/edit');
  await page.locator('#selection').filter({hasText:'OR5-GOLD-6'}).waitFor();
  assert.equal(new URL(page.url()).searchParams.get('sku'),'OR5-GOLD-6');
  await page.fill('#edit input[name=stock_quantity]','4');
  page.once('dialog',d=>d.dismiss());
  await page.click('#products-link');
  assert.equal(await page.inputValue('#edit input[name=stock_quantity]'),'4');
  page.once('dialog',d=>d.accept());
  await page.click('#products-link');
  await screen('products','/admin/products');
  // A fresh launch opens this URL directly, without a previous overview visit.
  await page.reload();
  await page.waitForSelector('#login');
  await page.fill('#token',token);
  await page.press('#token','Enter');
  await screen('products','/admin/products');
  assert.equal(await page.locator('#overview,#orders,#media,#payments,#catalog,#editor,#audit').count(),0);
  await page.goto(origin+'/admin/products#orders');
  await screen('orders','/admin/orders');
  await page.goto(origin+'/admin#orders');
  await page.fill('#token',token);
  await page.click('#connect');
  await screen('orders','/admin/orders');
  assert.equal(new URL(page.url()).hash,'');
  await page.click('#disconnect');
  await page.waitForSelector('#login');
  await page.setViewportSize({width:390,height:844});
  await scan();
  await page.fill('#token',reader);
  await page.click('#connect');
  await page.waitForSelector('#workspace');
  assert.ok(await page.isHidden('#customer-link'));
  await scan();
  for(const id of ['editorial','orders','catalog']){
    await page.click('#menu');
    await page.click('#sidebar a[href="/admin/'+routes[id]+'"]');
    assert.equal(await page.getAttribute('#menu','aria-expanded'),'false');
    await screen(id,'/admin/'+routes[id]);
    await scan();
  }
  await page.fill('#search','OR5-GOLD-6');
  await page.click('#rows button');
  await page.locator('#selection').filter({hasText:'OR5-GOLD-6'}).waitFor();
  assert.ok(await page.isDisabled('#edit input[name=gtin]'));
  await page.goto(origin+'/admin/customers/new');
  await page.fill('#token',reader);
  await page.click('#connect');
  await page.getByText('Customer access unavailable.',{exact:true}).waitFor();
  assert.equal(await page.locator('#customers,#customer-form').count(),0);
  assert.ok(!requests.some(p=>p.startsWith('/api/admin/customers')));
  assert.deepEqual(errors,[]);
  console.log('Admin sign-in, roles, navigation, SKU search, responsive layout and accessibility checks passed.');
}finally{
  await browser?.close();
  if(child.exitCode===null&&child.signalCode===null){
    const exit=once(child,'exit');
    child.kill();
    await exit;
  }
  rmSync(dir,{recursive:true,force:true});
}
