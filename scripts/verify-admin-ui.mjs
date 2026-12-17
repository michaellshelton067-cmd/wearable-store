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
  const errors=[];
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
  await page.goto(origin+'/admin');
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
  await page.click('#products-link');
  await page.waitForSelector('#product-staff');
  await scan();
  await page.keyboard.press('Control+k');
  await page.fill('#quick-find','OR5-GOLD-6');
  await page.click('#quick-results button');
  assert.match(await page.textContent('#selection'),/OR5-GOLD-6/);
  await page.click('#disconnect');
  await page.waitForSelector('#login');
  await page.setViewportSize({width:390,height:844});
  await scan();
  await page.fill('#token',reader);
  await page.click('#connect');
  await page.waitForSelector('#workspace');
  assert.ok(await page.isHidden('#customer-link'));
  await scan();
  for(const hash of ['editorial','orders','catalog']){
    await page.click('#menu');
    await page.click('a[href="#'+hash+'"]');
    assert.equal(await page.getAttribute('#menu','aria-expanded'),'false');
    assert.equal(new URL(page.url()).hash,'#'+hash);
    await scan();
  }
  await page.fill('#search','OR5-GOLD-6');
  await page.click('#rows button');
  assert.ok(await page.isDisabled('#edit input[name=gtin]'));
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
