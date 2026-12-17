import test from 'node:test';
import assert from 'node:assert/strict';
import {cartPage} from '../lib/cart-page.mjs';
import {productPage} from '../lib/product-page.mjs';
import {CartConflict} from '../../src/customer-cart.mjs';
const origin='http://127.0.0.1:3179',local='http://127.0.0.1:9000';
const env={PRIVATE_PREVIEW_PASSWORD:'1'.repeat(64),PRODUCT_READ_TOKEN:'2'.repeat(64),PRODUCT_ADMIN_URL:'http://127.0.0.1:8196',
  CUSTOMER_AUTH_ENABLED:'true',CUSTOMER_ALLOWED_ORIGIN:origin,CUSTOMER_DATABASE_URL:'postgresql://127.0.0.1/wearable_cart_ci',
  CI:'true',STACK_CI_TEST:'true',NATIVE_CART_SANDBOX_ENABLED:'true',MEDUSA_CART_CHANNEL_ID:'sc_test',MEDUSA_CART_REGION_ID:'reg_test',
  MEDUSA_CART_PUBLISHABLE_KEY:'test-key',MEDUSA_PUBLISHABLE_KEY:'test-key',MEDUSA_CART_VARIANT_IDS:'variant_test',MEDUSA_CUSTOMER_URL:local,MEDUSA_CART_URL:local};
const auth='Basic '+Buffer.from('preview:'+env.PRIVATE_PREVIEW_PASSWORD).toString('base64');
function req(body,headers={},path='/cart'){
  return new Request('http://localhost:3179'+path,{method:body===undefined?'GET':'POST',
    headers:{host:'127.0.0.1:3179',authorization:auth,origin,'content-type':'application/x-www-form-urlencoded',...headers},body});
}
const authenticate=async()=>({session:{customerId:'cus_owner',accessToken:'test-private'},pool:{query:async()=>({rows:[{attempts:1}]})}});
const add='action=add&variant=variant_test';
test('cart remains private and requires the loopback configuration, preview credentials and customer sign-in',async()=>{
 let calls=0;
 const options={env,authenticate:async()=>{calls++;throw Error('Authentication required');}};
 for(const patch of [{NATIVE_CART_SANDBOX_ENABLED:'false'},{CUSTOMER_AUTH_ENABLED:'false'},{MEDUSA_CUSTOMER_URL:'http://127.0.0.1:9001'},
   {CUSTOMER_DATABASE_URL:'postgresql://example.invalid/wearable_catalog'},{RAILWAY_ENVIRONMENT_ID:'x'},{MEDUSA_CART_PUBLISHABLE_KEY:'other'}]){
   assert.equal((await cartPage(req(),{...options,env:{...env,...patch}})).status,404);
 }
 assert.equal((await cartPage(req(undefined,{authorization:''}),options)).status,401);
 for(const request of [req(add,{origin:'null'}),req(add,{origin:'https://other.invalid'}),req(add,{host:'other.invalid'}),req(undefined,{},'/cart?cart_id=other')]){
   assert.equal((await cartPage(request,options)).status,403);
 }
 assert.equal(calls,0);
 const denied=await cartPage(req(),options);assert.equal(denied.status,401);assert.match(await denied.text(),/Sign in/);
});
test('customer cart accepts only bounded absolute quantities and opaque variant selection',async()=>{
 const actions=[];
 const options={env,authenticate,run:async(pool,session,native,action)=>{actions.push(action);}};
 for(const body of [add+'&price=1',add+'&cart_id=cart_test',add+'&customer=cus_other',add+'&quantity=2',add+'&variant=variant_test',
   'action=set&variant=variant_test&quantity=0&revision=1','action=set&variant=variant_test&quantity=1e2&revision=2',
   'action=remove&variant=variant_test','action=add&variant=variant_other','x'.repeat(1025)])
   assert.equal((await cartPage(req(body),options)).status,400);
 assert.equal((await cartPage(req(add,{'content-type':'application/json'}),options)).status,415);
 assert.equal(actions.length,0);
 for(const body of [add,'action=set&variant=variant_test&quantity=2&revision=1','action=remove&variant=variant_test&revision=2']){
  const r=await cartPage(req(body),options);assert.equal(r.status,303);assert.equal(r.headers.get('location'),'/cart');
 }
 assert.deepEqual(actions,[{kind:'add',variantId:'variant_test'},{kind:'set',variantId:'variant_test',quantity:2,revision:1},{kind:'set',variantId:'variant_test',quantity:0,revision:2}]);
});
test('cart displays only safe names, quantities and subtotals without credentials or checkout',async()=>{
 const item={variantId:'variant_test',quantity:2,name:'Band <test>',valid:true,limit:4,amount:2400};
 const options={env,authenticate,run:async()=>({items:[item],revision:3,subtotal:2400})};
 const r=await cartPage(req(),options);assert.equal(r.status,200);
 assert.match(r.headers.get('cache-control'),/no-store/);assert.match(r.headers.get('x-robots-tag'),/noindex/);
 const h=await r.text();assert.match(h,/Band &lt;test&gt;/);assert.match(h,/USD 24.00/);assert.match(h,/max="4" value="2"/);
 assert.match(h,/name="referrer" content="same-origin"/);assert.doesNotMatch(h,/test-private|cus_owner|href="\/checkout"|cart_id/);
 const stale=await cartPage(req(),{...options,run:async()=>({items:[{...item,valid:false}],revision:3,subtotal:null})});
 const text=await stale.text();assert.match(text,/Remove/);assert.doesNotMatch(text,/USD|Update|subtotal/);
 const conflict=await cartPage(req(add),{...options,run:async()=>{throw new CartConflict('private details');}});
 assert.equal(conflict.status,409);assert.doesNotMatch(await conflict.text(),/private details/);
});
test('product button appears only for eligible local variants in stock',async()=>{
 const path='/en/products/band',page={path,name:'Band',locale:'en',metadata:{title:'Band'},schema:{'@type':'Product'},variants:[{name:'Small',productID:'variant_test',sku:'S'}]};
 const product=async(config,available)=>productPage(req(undefined,{},path),{env:config,fetchImpl:async()=>Response.json({page,prices:{variant_test:{amount:1200,available}},
   revision:2,policy:{canonical:'https://preview.invalid'+path,alternates:{}},links:[],variants:[]})});
 const h=await (await product(env,1)).text();assert.match(h,/Add to test cart/);assert.match(h,/name="referrer" content="same-origin"/);
 for(const [config,available] of [[env,0],[{...env,MEDUSA_CART_VARIANT_IDS:'variant_other'},1],[{...env,NATIVE_CART_SANDBOX_ENABLED:'false'},1]])
   assert.doesNotMatch(await (await product(config,available)).text(),/Add to test cart/);
});
