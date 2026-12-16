import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {chromium} from '../storefront/node_modules/playwright-core/index.mjs';

export async function verifyRender(start,db,snapshot,pool){
  const key=randomBytes(32).toString('hex'),password=randomBytes(32).toString('hex');
  const admin='http://127.0.0.1:8196',base='http://127.0.0.1:3196';
  await start('.',['admin-server.mjs'],{DATABASE_URL:db.href,ADMIN_MODE:'local',ADMIN_PORT:'8196',
    DRAFT_STORAGE:'postgres',PRODUCT_READ_TOKEN:key},admin+'/admin');
  await start('storefront',['node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','3196'],
    {PRODUCT_ADMIN_URL:admin,PRODUCT_READ_TOKEN:key,PRIVATE_PREVIEW_PASSWORD:password},base+'/robots.txt');
  const page=snapshot.pages[0],url=base+page.path;
  const headers={Authorization:'Basic '+Buffer.from('preview:'+password).toString('base64')};
  assert.equal((await fetch(url)).status,401);
  assert.equal((await fetch(admin+'/api/internal/product-preview')).status,401);
  assert.equal((await fetch(base+'/en/products/absent',{headers})).status,404);
  const response=await fetch(url+'?source=test',{headers});
  assert.equal(response.status,200);
  assert.match(response.headers.get('cache-control'),/no-store/);
  assert.match(response.headers.get('x-robots-tag'),/noindex/);
  const html=await response.text();
  assert.ok(html.includes('data-revision="'+snapshot.revision+'"'));
  assert.ok(!html.includes(key)&&!html.includes(password)&&!html.includes('private_operation'));
  const old=snapshot.routes.find(r=>r.redirect&&r.path.startsWith('/en/'));
  if(old){
    const redirect=await fetch(base+old.path,{headers,redirect:'manual'});
    assert.equal(redirect.status,308);
    assert.equal(redirect.headers.get('location'),page.path);
  }
  const tea=await fetch(base+'/en/products/mountain-tea',{headers});
  assert.ok(tea.ok);
  if(tea.ok){
    const content=await tea.text();
    assert.ok(content.includes('LEAF-50g')&&content.includes('USD 8.00')&&content.includes('USD 12.00'));
    assert.ok(!content.includes('Oura'));
    console.log('Verified second family and two native prices');
  }
  const {inspectRendered}=await import('../scripts/product-inspector.mjs');
  await assert.rejects(inspectRendered(pool,'https://example.invalid',password,snapshot.id),/Local review/);
  const inspected=await inspectRendered(pool,base,password,snapshot.id);
  for(const result of inspected){
    console.log(result.width,JSON.stringify(result.lab));
    assert.ok(Object.values(result.checks).every(Boolean),JSON.stringify(result.checks));
  }
  const browser=await chromium.launch({channel:process.platform==='win32'?'msedge':'chrome'});
  try{
    for(const width of [390,1280]){
      const tab=await browser.newPage({viewport:{width,height:840},httpCredentials:{username:'preview',password}});
      const start=performance.now();
      await tab.goto(url);
      console.log('Local navigation at '+width+'px in '+Math.round(performance.now()-start)+' ms');
      await tab.evaluate(readFileSync(new URL('../storefront/node_modules/axe-core/axe.min.js',import.meta.url),'utf8'));
      const violations=await tab.evaluate(async()=> (await window.axe.run(document,{runOnly:{type:'tag',
        values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']}})).violations.map(v=>v.id));
      assert.deepEqual(violations,[]);
      assert.equal(await tab.title(),page.metadata.title);
      assert.equal(await tab.locator('meta[name=description]').getAttribute('content'),page.metadata.description);
      assert.equal(await tab.locator('link[rel=canonical]').getAttribute('href'),snapshot.discovery.pages[0].canonical);
      assert.equal(await tab.locator('h1').textContent(),page.name);
      assert.deepEqual(JSON.parse(await tab.locator('script[type="application/ld+json"]').textContent()),page.schema);
      assert.ok(await tab.locator('img').evaluate(img=>img.complete&&img.naturalWidth>0&&img.hasAttribute('height')));
      const body=await tab.locator('body').innerText();
      for(const v of page.variants)assert.ok(body.includes(v.sku));
      assert.match(body,/USD 399\.00/);
      assert.ok(await tab.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      await tab.keyboard.press('Tab');await tab.keyboard.press('Enter');
      await tab.waitForURL(base+'/collection');
      assert.ok(await tab.locator('a[href="'+page.path+'"]').count());
      await tab.close();
    }
  }finally{await browser.close();}
  console.log('Verified authenticated Next HTML, noindex, redirects, live prices, metadata, schema, image and keyboard navigation');
}
