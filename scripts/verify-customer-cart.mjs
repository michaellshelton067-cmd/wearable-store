// Run against a disposable local stack with one eligible variant and at least three units.
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {chromium} from '../storefront/node_modules/playwright-core/index.mjs';
import {localCartEnabled} from '../storefront/lib/cart-config.mjs';

const env=process.env;
assert.ok(localCartEnabled(env),'Disposable loopback cart configuration required');
const origin=env.CUSTOMER_ALLOWED_ORIGIN,path=env.CART_TEST_PRODUCT_PATH,variant=env.CART_TEST_VARIANT_ID;
assert.ok(/^\/en\/products\/[a-z0-9-]+$/.test(path)&&env.MEDUSA_CART_VARIANT_IDS.split(',').includes(variant));
assert.ok(/^[a-f0-9]{64}$/.test(env.PRIVATE_PREVIEW_PASSWORD));
const authorization='Basic '+Buffer.from('preview:'+env.PRIVATE_PREVIEW_PASSWORD).toString('base64');
const email=randomBytes(12).toString('hex')+'@example.invalid',password=randomBytes(24).toString('hex');
async function account(address,action='register'){
  const r=await fetch(origin+'/api/account/'+action,{method:'POST',redirect:'error',headers:{'Content-Type':'application/json',origin},
    body:JSON.stringify({email:address,password}),signal:AbortSignal.timeout(30000)});
  assert.equal(r.status,200);
  const cookie=r.headers.get('set-cookie');
  assert.ok(cookie?.startsWith('__Host-customer_session=')&&cookie.includes('Secure')&&cookie.includes('HttpOnly'));
  return cookie.split(';')[0];
}
const browser=await chromium.launch({headless:true,...(env.CART_TEST_BROWSER?{executablePath:env.CART_TEST_BROWSER}:{channel:'chrome'})});
try{
  const cookie=await account(email),other=await account('other'+email);
  const read=async who=>{
    const response=await fetch(origin+'/cart',{headers:{authorization,cookie:who},redirect:'error'});
    assert.equal(response.status,200);
    assert.match(response.headers.get('cache-control')||'',/no-store/);
    assert.match(response.headers.get('x-robots-tag')||'',/noindex/);
    const html=await response.text();
    assert.ok(!html.includes(who.split('=')[1])&&!html.includes(email)&&!html.includes(env.MEDUSA_CART_PUBLISHABLE_KEY));
    assert.doesNotMatch(html,/cart_[A-Z0-9]+|cus_[A-Z0-9]+|cali_[A-Z0-9]+/);
    return html;
  };
  const write=(body,source=origin)=>fetch(origin+'/cart',{method:'POST',redirect:'manual',headers:{origin:source,authorization,cookie},
    body:new URLSearchParams(body)});
  assert.equal((await fetch(origin+'/cart')).status,401);
  assert.equal((await fetch(origin+'/cart',{headers:{authorization}})).status,401);
  assert.match(await read(cookie),/cart is empty/);
  const tab=await browser.newPage({viewport:{width:390,height:840},httpCredentials:{username:'preview',password:env.PRIVATE_PREVIEW_PASSWORD}});
  tab.setDefaultTimeout(20000);
  await tab.goto(origin+'/account');
  await tab.getByLabel('Email').fill(email);
  await tab.getByLabel('Password').fill(password);
  await tab.getByRole('button',{name:'Sign in',exact:true}).click();
  await tab.getByText('You are signed in.').waitFor();
  await tab.getByRole('link',{name:'View test cart'}).click();
  await tab.getByText('Your cart is empty.').waitFor();
  await tab.goto(origin+path);
  assert.ok(/^variant_[A-Za-z0-9_-]+$/.test(variant));
  await tab.locator('.variant-list a[href$="?variant='+variant+'"]').click();
  assert.equal(await tab.locator('input[name=variant]').inputValue(),variant);
  const amount=await tab.locator('.selected-variant .price').textContent();
  assert.match(amount,/^USD \d+\.\d{2}$/);
  const expected='USD '+(3*Number(amount.slice(4))).toFixed(2);
  const add={action:'add',variant};
  assert.equal((await write(add,'https://other.invalid')).status,403);
  assert.equal((await write({...add,price:'1'})).status,400);
  await tab.getByRole('button',{name:'Add to test cart'}).click();
  assert.equal(await tab.locator('.cart-total strong').textContent(),amount);
  const revision=await tab.locator('input[name=revision]').first().inputValue();
  const limit=Number(await tab.getByRole('spinbutton').getAttribute('max'));
  if(limit<99)assert.equal((await write({action:'set',variant,quantity:String(limit+1),revision})).status,409);
  await tab.getByRole('spinbutton').fill('3');
  await tab.getByRole('button',{name:'Update'}).click();
  assert.equal(await tab.locator('.cart-total strong').textContent(),expected);
  assert.equal((await write({action:'set',variant,quantity:'2',revision})).status,409);
  assert.equal((await write(add)).status,303);
  assert.ok((await read(cookie)).includes(expected));
  assert.match(await read(other),/cart is empty/);
  assert.ok((await read(await account(email,'login'))).includes(expected));
  await tab.evaluate(readFileSync(new URL('../storefront/node_modules/axe-core/axe.min.js',import.meta.url),'utf8'));
  for(const width of [390,1280]){
    await tab.setViewportSize({width,height:840});
    assert.ok(await tab.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    const violations=await tab.evaluate(async()=> (await window.axe.run(document,{runOnly:{type:'tag',
      values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']}})).violations.map(v=>v.id));
    assert.deepEqual(violations,[]);
  }
  await tab.getByRole('button',{name:/Remove/}).click();
  await tab.getByText('Your cart is empty.').waitFor();
  assert.match(await read(cookie),/cart is empty/);
  console.log('Verified authenticated cart, quantity, removal, isolation, re-login, stale and cross-origin denial, and two viewport checks');
}finally{await browser.close();}
