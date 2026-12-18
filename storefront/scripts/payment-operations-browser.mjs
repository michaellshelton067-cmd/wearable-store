import {spawn} from 'node:child_process';
import {randomBytes,createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';
import {once} from 'node:events';

const url=new URL(process.env.GATEWAY_TEST_URL);
assert.ok(url.hostname==='127.0.0.1'&&url.pathname==='/wearable_gateway_ci'&&!url.search);
const random=()=>randomBytes(32).toString('hex');
const hash=s=>createHash('sha256').update(s).digest('hex');
const staff=random(),step=random(),reader=random();
const grants=['health','reports','disputes','notices','finance','audit','settle'];
const child=spawn(process.execPath,['admin-server.mjs'],{cwd:new URL('../../',import.meta.url),stdio:['ignore','pipe','pipe'],
 env:{...process.env,ADMIN_MODE:'local',ADMIN_PORT:'0',ADMIN_READER_TOKEN:reader,DRAFT_STORAGE:'postgres',DATABASE_URL:url.href,
 PAYMENT_SETTINGS_SOURCE:'admin',PAYMENT_STAFF:JSON.stringify([{id:'tester',digest:hash(staff),step:hash(step),grants}])}});
let browser;
try{
 const [base,token]=await new Promise((resolve,reject)=>{
  let data='';
  child.once('exit',()=>reject(Error('Admin stopped')));
  child.stdout.on('data',chunk=>{
   data+=chunk;
   const found=data.match(/Private admin: (http:\/\/127.0.0.1:\d+)\s+Session token: ([a-f0-9]{64})/);
   if(found)resolve(found.slice(1));
  });
 });
 const endpoint=base+'/api/admin/payments/operations';
 for(const [auth,action,code] of [[reader,'health',403],[token,'ledger',403],[token,'retain',403],[token,'health',200]]){
  const result=await fetch(endpoint,{method:'POST',headers:{Authorization:'Bearer '+auth,'X-Payment-Staff':staff},body:JSON.stringify({action})});
  assert.equal(result.status,code);
  const body=await result.text();
  for(const value of [token,staff,reader,step])assert.ok(!body.includes(value));
 }
 browser=await chromium.launch({...(process.env.ADMIN_TEST_BROWSER?{executablePath:process.env.ADMIN_TEST_BROWSER}:{channel:process.platform==='win32'?'msedge':'chrome'}),headless:true});
 const page=await browser.newPage();
 page.setDefaultTimeout(12000);
 await page.goto(base+'/admin/payments');
 await page.fill('#token',token);await page.click('#connect');
 await page.click('#payment-operations summary');
 await page.fill('#payment-staff',staff);
 const pane=page.locator('#payment-operations');
 for(const width of [390,1280]){
  await page.setViewportSize({width,height:850});
  for(const name of ['Health','Disputes','Payouts','Reconciliation','Payment notices','Staff audit','Payment report']){
   const [response]=await Promise.all([page.waitForResponse(r=>r.url()===endpoint),pane.getByRole('button',{name,exact:true}).click()]);
   assert.equal(response.status(),200);
   await pane.getByText('Operation completed.',{exact:true}).waitFor();
   assert.ok(await pane.evaluate(el=>el.scrollWidth<=el.clientWidth+2),name+' overflow at '+width);
  }
 }
 await pane.getByRole('button',{name:'Clear credentials'}).click();
 assert.ok(!(await page.inputValue('#payment-staff')));
 console.log('Payment operations, restricted actions, credential clearing and both viewport widths passed');
}finally{
 await browser?.close();
 if(child.exitCode===null){const done=once(child,'exit');child.kill();await done;}
}
