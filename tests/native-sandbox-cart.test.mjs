import test from 'node:test';
import assert from 'node:assert/strict';
import {nativeSandboxCart} from '../src/native-sandbox-cart.mjs';
const env={NATIVE_CART_SANDBOX_ENABLED:'true',STACK_CI_TEST:'true',CI:'true',MEDUSA_CART_URL:'http://127.0.0.1:9000',
 MEDUSA_CART_PUBLISHABLE_KEY:'test-key',MEDUSA_CART_REGION_ID:'reg_test',MEDUSA_CART_CHANNEL_ID:'sc_test',MEDUSA_CART_VARIANT_IDS:'variant_small'};
const session={customerId:'cus_test',accessToken:'test-token'};
const empty={id:'cart_test',customer:{id:'cus_test'},region_id:'reg_test',sales_channel_id:'sc_test',currency_code:'usd',completed_at:null,items:[]};
const defaultOffer=()=>({variantId:'variant_small',productId:'prod_test',amount:1234,available:3});
function harness({cart=empty,offer=defaultOffer,visible=true,unitPrice=12.34}={}){
 let state=structuredClone(cart);const calls=[];
 const fetchImpl=async(url,options)=>{
  assert.equal(url.origin,env.MEDUSA_CART_URL);assert.equal(options.redirect,'error');
  assert.equal(options.headers.Authorization,'Bearer '+session.accessToken);assert.equal(options.headers['x-publishable-api-key'],'test-key');
  const body=options.body?JSON.parse(options.body):null,method=options.method;
  calls.push({path:url.pathname,method,body});
  if(url.pathname==='/store/products/prod_test'){
   assert.equal(url.searchParams.get('sales_channel_id'),'sc_test');
   return visible?Response.json({product:{id:'prod_test',status:'published',variants:[{id:'variant_small',manage_inventory:true,allow_backorder:false,inventory_quantity:3,calculated_price:{currency_code:'usd',calculated_amount:12.34}}]}}):new Response('',{status:404});
  }
  if(url.pathname==='/store/carts'&&method==='POST')return Response.json({cart:state});
  if(method==='GET')return Response.json({cart:state});
  if(method==='DELETE'){state.items=[];return Response.json({parent:state});}
  state.items=[{id:'cali_test',variant_id:'variant_small',quantity:body.quantity,unit_price:unitPrice}];
  return Response.json({cart:state});
 };
 return {calls,service:nativeSandboxCart({env,fetchImpl,resolveOffer:offer})};
}
test('cart adapter refuses non-disposable environments before networking',()=>{
 for(const patch of [{CI:'false'},{STACK_CI_TEST:'false'},{NATIVE_CART_SANDBOX_ENABLED:'false'},{RAILWAY_ENVIRONMENT_ID:'test'},
  {RAILWAY_PUBLIC_DOMAIN:'test'},{MEDUSA_CART_URL:'https://example.invalid'},{MEDUSA_CART_URL:'http://127.0.0.1:9000/path'},
  {MEDUSA_CART_VARIANT_IDS:'variant_test,invalid'}])
  assert.throws(()=>nativeSandboxCart({env:{...env,...patch},resolveOffer:defaultOffer,fetchImpl:()=>assert.fail()}));
});
test('server-owned native cart adapter uses absolute quantities, provider price and no supplied cart totals',async()=>{
 const {service,calls}=harness();
 assert.deepEqual(await service.create(session),{id:'cart_test',items:[]});
 assert.deepEqual(calls[0].body,{region_id:'reg_test',sales_channel_id:'sc_test'});
 const first=await service.setQuantity(session,'cart_test','variant_small',2);
 assert.deepEqual(first.items,[{id:'cali_test',variantId:'variant_small',quantity:2,unitAmount:1234}]);
 assert.deepEqual(calls.at(-1).body,{variant_id:'variant_small',quantity:2});
 const writes=()=>calls.filter(c=>c.method!=='GET').length,previous=writes();
 await service.setQuantity(session,'cart_test','variant_small',2);assert.equal(writes(),previous);
 await service.setQuantity(session,'cart_test','variant_small',1);
 assert.deepEqual(calls.at(-1).body,{quantity:1});
 assert.equal(calls.at(-1).path,'/store/carts/cart_test/line-items/cali_test');
 const removed=await service.setQuantity(session,'cart_test','variant_small',0);
 assert.deepEqual(removed.items,[]);assert.equal(calls.at(-1).method,'DELETE');
 assert.ok(calls.every(c=>!c.path.includes('complete')&&!c.path.includes('payment')));
});
test('foreign, completed, non-USD and wrong-channel carts are rejected before a write',async()=>{
 for(const patch of [{customer:{id:'cus_other'}},{completed_at:'2026-12-17'},{currency_code:'eur'},{sales_channel_id:'sc_other'},{region_id:'reg_other'},{id:'cart_other'}]){
  const {service,calls}=harness({cart:{...empty,...patch}});
  await assert.rejects(service.setQuantity(session,'cart_test','variant_small',1),/scope mismatch/);
  assert.equal(calls.length,1);assert.equal(calls[0].method,'GET');
 }
});
test('unapproved variants, unavailable offer, stock or native visibility never mutate cart',async()=>{
 const {service,calls}=harness();
 for(const [v,q] of [['variant_other',1],['variant_small',-1],['variant_small',1.5],['variant_small',100]])await assert.rejects(service.setQuantity(session,'cart_test',v,q));
 assert.equal(calls.length,0);
 for(const config of [{offer:()=>null},{offer:()=>({...defaultOffer(),available:0})},{visible:false}]){
  const h=harness(config);
  await assert.rejects(h.service.setQuantity(session,'cart_test','variant_small',1));
  assert.ok(h.calls.every(c=>c.method==='GET'));
 }
});
test('unverified price or provider identity cannot be represented as a successful operation',async()=>{
 const h=harness({unitPrice:12.35});
 await assert.rejects(h.service.setQuantity(session,'cart_test','variant_small',1),/outcome unverified/);
 const {service,calls}=harness();
 await assert.rejects(service.read({customerId:'cus_test'},'cart_test'),/session required/);
 assert.equal(calls.length,0);
});

test('only a single released, non-retired variant can supply an approved offer',async()=>{
 const {cartOffer}=await import('../src/product-publication.mjs');
 const id='variant_small';
 const row={snapshot:{id:'prod_test',fields:{variants:[{id}],privateNote:'hidden'},
    pages:[{locale:'en',path:'/en/products/band',variants:[{productID:id,name:'Small'}]}]}};
 const commerce=async()=>({[id]:{available:3,amount:1234}});
 assert.deepEqual(await cartOffer([row],id,commerce),{variantId:id,productId:'prod_test',name:'Small',path:'/en/products/band',available:3,amount:1234});
 for(const rows of [[],[row,row]])assert.equal(await cartOffer(rows,id,commerce),null);
 assert.equal(await cartOffer([row],id,async()=>({[id]:{amount:-1,available:4}})),null);
 row.snapshot.fields.variants[0].retired=true;
 assert.equal(await cartOffer([row],id,commerce),null);
});
test('rejects drafts, restricted inventory, unverified native prices and missing coverage before write',async()=>{
 for(const change of [{status:'draft'},{manage_inventory:false},{allow_backorder:true},{inventory_quantity:0},
    {calculated_price:{calculated_amount:12.35,currency_code:'usd'}},{calculated_price:{calculated_amount:12.34,currency_code:'eur'}}]){
   let writes=0;
   const service=nativeSandboxCart({env,resolveOffer:defaultOffer,fetchImpl:async(url,opts)=>{
    if(opts.method!=='GET')writes++;
    if(url.pathname.startsWith('/store/carts'))return Response.json({cart:empty});
    return Response.json({product:{id:'prod_test',status:change.status??'published',variants:[
      {id:'variant_small',inventory_quantity:2,manage_inventory:true,allow_backorder:false,calculated_price:{currency_code:'usd',calculated_amount:12.34},...change}
    ]}});
   }});
   await assert.rejects(service.setQuantity(session,'cart_test','variant_small',1));assert.equal(writes,0);
 }
});
