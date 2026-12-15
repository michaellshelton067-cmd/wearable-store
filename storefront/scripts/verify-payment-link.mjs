import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';

export async function verifyLink({origin,owner,number,token,id}){
 assert.ok(origin==='http://127.0.0.1:3181'&&process.env.CI==='true'&&process.env.STACK_CI_TEST==='true');
 const browser=await chromium.launch({channel:process.platform==='win32'?'msedge':'chrome',headless:true});
 let stage='session';
 try{
  const context=await browser.newContext();
  await context.addCookies([{name:'__Host-customer_session',value:owner.split('=')[1],secure:true,httpOnly:true,
   domain:'127.0.0.1',path:'/',sameSite:'Lax'}]);
  const page=await context.newPage();
  let exposed=false;
  page.on('request',r=>{if(r.url().includes(token))exposed=true;});
  stage='open';
  await page.goto(origin+'/orders#resume='+number+'.'+token);
  const resume=page.getByRole('button',{name:'Resume this payment'});
  await resume.waitFor();
  assert.ok(!page.url().includes(token));
  stage='redeem';
  const [response]=await Promise.all([
   page.waitForResponse(r=>r.url().includes('/api/checkout/recovery?')&&r.url().includes('action=redeem')),resume.click()
  ]);
  assert.ok(response.status()===200&&(await response.json()).id===id);
  await page.getByRole('heading',{name:'Test payment'}).waitFor();
  assert.ok(!exposed);
  console.log('Verified private link redemption, fragment removal and unchanged payment in browser');
 }catch{throw Error('Private order link browser check failed during '+stage);}
 finally{await browser.close();}
}
