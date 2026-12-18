import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createRequire} from 'node:module';
import {setTimeout as delay} from 'node:timers/promises';
import {chromium} from 'playwright-core';

const origin='http://127.0.0.1:3183';
const server=spawn(process.execPath,[createRequire(import.meta.url).resolve('next/dist/bin/next'),
 'start','--hostname','127.0.0.1','--port','3183'],{
 cwd:new URL('../',import.meta.url),stdio:'inherit',
 env:{PATH:process.env.PATH,SystemRoot:process.env.SystemRoot,NODE_ENV:'production',NEXT_TELEMETRY_DISABLED:'1',
  CUSTOMER_AUTH_ENABLED:'true',CHECKOUT_SANDBOX_ENABLED:'true',PAYMENTS_SANDBOX_ENABLED:'true'}
});
let browser;
try{
 for(let i=0;i<60;i++){
  if(server.exitCode!==null)throw Error('Server exited');
  if(await fetch(origin+'/checkout').then(r=>r.ok,()=>false))break;
  await delay(500);
 }
 browser=await chromium.launch({channel:process.platform==='win32'?'msedge':'chrome',headless:true});
 for(const mode of ['payment','expressCheckout','paypal']){
  const page=await browser.newPage();
  page.setDefaultTimeout(8000);
  const calls=[];
  const id='ab740496-76b0-450d-bcec-a09af56b291d';
  await page.addInitScript(()=>localStorage.setItem('ring-edit-draft-v1',JSON.stringify([{id:'gold',size:6,qty:1}])));
  await page.route('**/*',async route=>{
   const url=new URL(route.request().url());
   if(url.origin==='https://js.stripe.com')return route.fulfill({contentType:'application/javascript',body:`
    window.Stripe=()=>({
     elements:()=>({submit:async()=>({}),create:type=>{
      const callbacks={};
      return {on:(name,cb)=>callbacks[name]=cb,mount:el=>{
       el.innerHTML='<button>'+type+'</button>';
       el.firstChild.onclick=()=>callbacks.confirm?.();
       callbacks.ready?.();
      },destroy:()=>{}};
     }}),
     confirmPayment:async()=>{window.confirmed=true;return {};}
    });
   `});
   if(url.origin==='https://www.sandbox.paypal.com')return route.fulfill({contentType:'text/html',body:'Sandbox approval'});
   if(url.origin!==origin)return route.abort();
   if(url.pathname==='/api/checkout/preview')return route.fulfill({json:{
    shipping_options:[{carrier:'Test',service:'Ground'}],total_cents:25000,tax_cents:100,shipping_cents:500,
    expires_at:Date.now()+60000,payment:{id,methods:['stripe','paypal']}
   }});
   if(url.pathname==='/api/checkout/payment'){
    assert.equal(url.searchParams.get('id'),id);
    const action=url.searchParams.get('action');
    calls.push(action);
    return route.fulfill({json:action!=='start'?{state:'paid'}:mode==='paypal'?
     {approval:'https://www.sandbox.paypal.com/checkoutnow?token=TEST'}:{publicKey:'pk_test_fixture',clientSecret:'fixture'}});
   }
   return route.continue();
  });
  await page.goto(origin+'/checkout');
  await page.getByText('Quantity 1',{exact:false}).waitFor();
  for(const [name,value] of [['State code','PA'],['ZIP code','19001'],['Test city','Test'],['Test street address','1 Test']])
   await page.getByLabel(name).fill(value);
  await page.getByText('Request sandbox rates').click();
  if(mode==='paypal'){
   await page.getByText('PayPal sandbox',{exact:true}).click();
   await page.waitForURL('https://www.sandbox.paypal.com/**');
   await page.goto(origin+'/checkout?payment='+id+'&approved=1');
  }else{
   await page.getByText('Stripe test checkout').click();
   await page.getByText(mode==='payment'?'Confirm test payment':'expressCheckout',{exact:true}).click();
   assert.equal(await page.evaluate(()=>window.confirmed),true);
  }
  await page.getByText('Sandbox payment status: paid.',{exact:false}).waitFor();
  assert.deepEqual(calls,['start',mode==='paypal'?'capture':'status']);
  await page.close();
 }
 console.log('Simulated Stripe Payment Element, express confirmation and PayPal return passed');
}finally{await browser?.close();server.kill();}
