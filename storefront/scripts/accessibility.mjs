import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createRequire} from 'node:module';
import {setTimeout as delay} from 'node:timers/promises';
import {chromium} from 'playwright-core';

const resolve=createRequire(import.meta.url).resolve;
const origin='http://127.0.0.1:3182';
const server=spawn(process.execPath,[resolve('next/dist/bin/next'),'start','--hostname','127.0.0.1','--port','3182'],{
 cwd:new URL('../',import.meta.url),stdio:'inherit',
 env:{...process.env,NEXT_TELEMETRY_DISABLED:'1',NODE_ENV:'production',CUSTOMER_AUTH_ENABLED:'false',
  CHECKOUT_SANDBOX_ENABLED:'false',PAYLOAD_INTERNAL_URL:'',DRAFT_CATALOG_URL:'',STOREFRONT_BRAND_PROFILE:'ouraDemo'}
});
let browser;
try{
 for(let i=0;i<40;i++){
  assert.equal(server.exitCode,null,'Storefront exited before readiness');
  const response=await fetch(origin,{signal:AbortSignal.timeout(3000)}).catch(()=>null);
  if(response?.ok){await response.text();break;}
  await delay(500);
 }
 assert.equal(server.exitCode,null);
 browser=await chromium.launch({channel:process.platform==='win32'?'msedge':'chrome',headless:true});
 const failures=[];
 for(const width of [375,1280]){
  const page=await browser.newPage({viewport:{width,height:850},reducedMotion:'reduce'});
  page.setDefaultTimeout(10000);
  page.on('pageerror',error=>failures.push([width,'page error',error.message]));
  for(const path of ['/','/oura-ring-5/gold','/draft','/checkout','/account','/orders']){
   const response=await page.goto(origin+path,{waitUntil:'networkidle'});
   assert.equal(response.status(),200,path);
   assert.match(response.headers()['x-robots-tag']??'',/noindex/);
   if(path==='/oura-ring-5/gold'){
    const size=page.getByRole('button',{name:/^Size 6,/});
    await size.focus();
    await page.keyboard.press('Space');
    assert.equal(await size.getAttribute('aria-pressed'),'true');
    await page.getByRole('button',{name:'Add to draft cart'}).press('Enter');
    await page.getByText(/Added to draft cart/).waitFor();
   }
   if(path==='/checkout')await page.getByRole('button',{name:'Increase'}).waitFor();
   await page.addScriptTag({path:resolve('axe-core/axe.min.js')});
   const issues=await page.evaluate(async()=>{
    const result=await window.axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']}});
    const issues=result.violations.map(v=>[v.id,v.nodes.map(node=>node.target.join(' '))]);
    if(document.documentElement.scrollWidth>innerWidth)issues.push(['horizontal overflow',document.documentElement.scrollWidth]);
    if(document.querySelectorAll('main h1').length!==1)issues.push(['main heading']);
    return issues;
   });
   if(issues.length)failures.push([width,path,issues]);
  }
  await page.close();
 }
 assert.deepEqual(failures,[]);
 console.log('Storefront automated accessibility and keyboard checks passed at both widths');
}finally{
 await browser?.close();
 server.kill();
}
