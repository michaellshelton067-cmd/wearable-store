import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {chromium} from 'playwright-core';

const database=new URL(process.env.CRM_TEST_URL);
assert.equal(database.hostname,'127.0.0.1');
assert.equal(database.pathname,'/wearable_crm_ci');
const reader=randomBytes(32).toString('hex');
const server=spawn(process.execPath,['admin-server.mjs'],{cwd:new URL('../../',import.meta.url),
 env:{...process.env,ADMIN_MODE:'local',ADMIN_PORT:'0',DRAFT_STORAGE:'postgres',DATABASE_URL:database.href,
  ADMIN_CUSTOMERS_ENABLED:'true',CATALOG_WRITES_PAUSED:'false',ADMIN_READER_TOKEN:reader},stdio:['ignore','pipe','pipe']});
let browser;
try{
 const [,base,token]=await new Promise((resolve,reject)=>{
  let output='';
  server.once('exit',()=>reject(Error('Admin failed to start')));
  server.stdout.on('data',part=>{
   output+=part;
   const match=output.match(/Private admin: (http:\/\/127\.0\.0\.1:\d+)\s+Session token: ([a-f0-9]{64})/);
   if(match)resolve(match);
  });
 });
 const customer='/api/admin/customers';
 const api=(path,body,method='POST',key=token)=>fetch(base+customer+path,{method,headers:{
  Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify(body)});
 const suffix=randomBytes(6).toString('hex'),name='Test '+suffix,email=suffix+'@example.invalid';
 const first=await (await api('',{name,email})).json();
 assert.ok(first.id);
 assert.equal((await api('',{name,email:email.toUpperCase()})).status,409);
 assert.equal((await api('/'+first.id,undefined,'GET',reader)).status,403);
 const edits=await Promise.all(['first','second'].map(note=>api('/'+first.id,{note,revision:1},'PATCH')));
 assert.deepEqual(edits.map(r=>r.status).sort(),[200,409]);
 const detail=await (await api('/'+first.id,undefined,'GET')).json();
 assert.equal(detail.timeline.length,2);
 assert.deepEqual(detail.timeline[0].fields,['note']);
 const list=await (await api('/search',{query:suffix})).json();
 assert.equal(list.count,1);assert.ok(!('note' in list.rows[0]));
 const batch='page-'+randomBytes(6).toString('hex');
 for(let i=0;i<21;i++)assert.equal((await api('',{name:'Shared name',tags:[batch]})).status,201);
 const pages=await Promise.all([1,2].map(async page=>(await api('/search',{tag:batch,sort:'name',page})).json()));
 assert.equal(pages[0].count,21);
 assert.equal(pages[0].rows.length,20);
 assert.equal(new Set(pages.flatMap(p=>p.rows.map(r=>r.id))).size,21);
 assert.equal((await api('/search',{sort:'constructor'})).status,422);
 browser=await chromium.launch({...(process.env.ADMIN_TEST_BROWSER?{executablePath:process.env.ADMIN_TEST_BROWSER}:{channel:process.platform==='win32'?'msedge':'chrome'}),headless:true});
 const page=await browser.newPage({viewport:{width:390,height:840}});
 page.setDefaultTimeout(10000);
 async function login(key){
  await page.fill('#token',key);await page.click('#connect');await page.waitForSelector('#workspace');
 }
 await page.goto(base+'/admin/customers/new');
 await login(token);
 await page.fill('#customer-form [name=name]',name);
 page.once('dialog',dialog=>dialog.dismiss());
 await page.click('#menu');
 await page.click('#products-link');
 assert.equal(await page.inputValue('#customer-form [name=name]'),name);
 assert.equal(new URL(page.url()).pathname,'/admin/customers/new');
 await page.fill('#customer-form [name=tags]',suffix);
 await page.fill('#customer-form [name=note]','Internal <strong>note</strong>');
 await page.click('#customer-save');
 await page.getByText('Profile saved.',{exact:true}).waitFor();
 const second=page.url().split('/').pop();
 assert.notEqual(second,first.id);
 await page.click('#customer-cancel');
 await page.fill('#customer-search [name=query]',suffix);
 await page.getByText('Search customers',{exact:true}).click();
 await page.waitForFunction(()=>document.querySelector('#customer-status').textContent.startsWith('2 profiles'));
 await page.fill('#customer-search [name=tag]',suffix);
 await page.getByText('Search customers',{exact:true}).click();
 await page.waitForFunction(()=>document.querySelectorAll('#customer-rows tr').length===1);
 await page.click('#customer-rows a');
 assert.equal(await page.inputValue('#customer-form textarea'),'Internal <strong>note</strong>');
 await page.keyboard.press('Control+k');
 await page.fill('#quick-find','OR5-GOLD-6');
 await page.click('#quick-results button');
 await page.locator('#selection').filter({hasText:'OR5-GOLD-6'}).waitFor();
 assert.match(await page.textContent('#selection'),/OR5-GOLD-6/);
 await page.click('#disconnect');
 await page.waitForSelector('#login');
 await login(reader);
 assert.ok(await page.isHidden('#customer-link'));
 assert.ok(await page.isHidden('#customers'));
 console.log('Customer creation, contacts, concurrency, redaction, search, notes, SKU shortcut and reader checks passed');
}finally{await browser?.close();server.kill();}
