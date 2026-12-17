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

const estimateEnv={...env,PRODUCT_CATALOG_URL:'http://127.0.0.1:8197',PRODUCT_ADMIN_URL:undefined,
 CHECKOUT_SANDBOX_ENABLED:'true',SHIPPO_TEST_TOKEN:'shippo_test_fixture',STRIPE_TEST_SECRET_KEY:'sk_test_fixture',
 SHIPPO_TEST_ORIGIN:'{"country":"US"}',SHIPPO_TEST_PARCEL:'{"weight":"1","mass_unit":"oz"}'};
const estimate='action=estimate&revision=3&city=Exampletown&street1=100+Test+Way&state=pa&postalCode=19001';
const item={variantId:'variant_test',quantity:2,name:'Band',valid:true,limit:4,amount:2468};
const summary={revision:3,items:[item],subtotal:2468};
function quoteFixture(){
 const requests=[];
 const fetchImpl=async(url,init)=>{
  requests.push([url,init]);
  if(url==='https://api.goshippo.com/shipments/')return Response.json({test:true,rates:[
    {provider:'Test <carrier>',servicelevel:{name:'Ground'},object_id:'private-rate-id',amount:'5.02',currency:'USD'}]});
  if(url==='https://api.stripe.com/v1/tax/calculations')return Response.json({id:'taxcalc_fixture',livemode:false,currency:'usd',tax_amount_exclusive:120});
  throw Error('Unexpected request');
 };
 return {requests,options:{env:estimateEnv,authenticate,run:async()=>summary,fetchImpl}};
}
test('delivery estimate uses signed-in cart quantities and amounts, without an order or browser-provided totals',async()=>{
 const {requests,options}=quoteFixture();
 assert.match(await (await cartPage(req(),options)).text(),/Estimate shipping and tax/);
 const reads=[];
 const response=await cartPage(req(estimate),{...options,run:async(pool,session,native,action)=>{
   reads.push([session.customerId,action]);return summary;
 }});
 assert.equal(response.status,200);
 assert.deepEqual(reads,[['cus_owner',undefined],['cus_owner',undefined]]);
 assert.equal(requests.length,2);
 const shipment=JSON.parse(requests[0][1].body),body=requests[1][1].body;
 assert.equal(shipment.parcels.length,2);assert.equal(shipment.address_to.state,'PA');
 assert.equal(body.get('line_items[0][amount]'),'2468');
 assert.equal(body.get('line_items[0][reference]'),'variant_test');
 assert.equal(body.get('shipping_cost[amount]'),'502');
 const h=await response.text();
 for(const value of ['USD 24.68','USD 5.02','USD 1.20','USD 30.90','Test &lt;carrier&gt;','No order was placed'])assert.ok(h.includes(value),value);
 assert.doesNotMatch(h,/sk_test|shippo_test|private-rate-id|taxcalc_fixture|Exampletown|Test Way|19001|cus_owner/);
 assert.match(response.headers.get('cache-control'),/no-store/);
});
test('malformed, disabled, cross-origin, anonymous, stale and throttled estimates stop before providers',async()=>{
 const {requests,options}=quoteFixture();
 for(const invalid of [estimate+'&price=1',estimate+'&variant=variant_test',estimate+'&state=CA',estimate+'&action=add',
   estimate.replace('pa&','xx&'),estimate.replace('19001','bad'),estimate.replace('Exampletown','%0A')])
   assert.equal((await cartPage(req(invalid),options)).status,400);
 for(const patch of [{CHECKOUT_SANDBOX_ENABLED:'false'},{SHIPPO_TEST_TOKEN:'wrong'},{STRIPE_TEST_SECRET_KEY:'wrong'}]){
  const disabled={...options,env:{...estimateEnv,...patch}};
  assert.equal((await cartPage(req(estimate),disabled)).status,404);
  assert.doesNotMatch(await (await cartPage(req(),disabled)).text(),/Estimate shipping and tax/);
 }
 assert.equal((await cartPage(req(estimate,{origin:'null'}),options)).status,403);
 assert.equal((await cartPage(req(estimate),{...options,authenticate:async()=>{throw Error('Authentication required');}})).status,401);
 assert.equal((await cartPage(req(estimate.replace('revision=3','revision=2')),options)).status,409);
 const limited=async()=>({session:{customerId:'cus_owner'},pool:{query:async()=>({rows:[{attempts:6}]})}});
 assert.equal((await cartPage(req(estimate),{...options,authenticate:limited})).status,429);
 assert.equal(requests.length,0);
});
test('estimates fail closed if rates are missing or cart contents change during a quote',async()=>{
 for(const change of [{revision:4},{subtotal:null},{items:[{...item,valid:false}]},
   {items:[{...item,amount:2600}],subtotal:2600},{items:[{...item,quantity:1}]}]){
   const {requests,options}=quoteFixture();let reads=0;
   const r=await cartPage(req(estimate),{...options,run:async()=>reads++?{...summary,...change}:summary});
   assert.equal(r.status,409);assert.equal(requests.length,2);assert.doesNotMatch(await r.text(),/Estimated total/);
 }
 const {options}=quoteFixture();
 const r=await cartPage(req(estimate),{...options,fetchImpl:async()=>Response.json({test:true,rates:[]})});
 assert.equal(r.status,503);assert.doesNotMatch(await r.text(),/Estimated total/);
});
