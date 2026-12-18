import test from 'node:test';
import assert from 'node:assert/strict';
import {productPage} from '../lib/product-page.mjs';
const env={PRIVATE_PREVIEW_PASSWORD:'1'.repeat(64),PRODUCT_READ_TOKEN:'2'.repeat(64),PRODUCT_ADMIN_URL:'http://127.0.0.1:8196',STACK_CI_TEST:'true'};
const authorization='Basic '+Buffer.from('preview:'+env.PRIVATE_PREVIEW_PASSWORD).toString('base64');
const req=(path,auth=authorization)=>new Request('http://127.0.0.1:3196'+path,{headers:auth?{authorization:auth}:{}});
const catalog={heading:'Products',intro:null,list:[{name:'Band <special>',category:'Wearables',description:'Approved & accurate',path:'/en/products/band',minAmount:2000,maxAmount:2100,available:2,image:true}],page:1,count:1};
const detail={page:{name:'Band',path:'/en/products/band',locale:'en',metadata:{title:'Band title',description:'Approved band',socialTitle:'Band',socialDescription:'Approved band'},schema:{'@type':'Product',name:'Band'},variants:[{name:'Small',sku:'BAND-S',productID:'var_1'}],sections:[{label:'Details',text:'## Fit details\nMaterial'}]},policy:{canonical:'https://preview.invalid/en/products/band',alternates:{}},prices:{var_1:{amount:2000,available:2}},image:null,links:[],variants:[],revision:4};
const mock=(data,path)=>async(url,options)=>{
 assert.equal(url.origin,'http://127.0.0.1:8196');assert.equal(url.pathname,'/api/internal/product-preview');assert.equal(url.searchParams.get('path'),path);
 assert.equal(options.headers.Authorization,'Bearer '+env.PRODUCT_READ_TOKEN);assert.equal(options.redirect,'error');assert.equal(options.cache,'no-store');return Response.json(data);
};
test('private catalog and search authenticate before upstream reads',async()=>{
 for(const path of ['/collection','/browse?q=test','/en/products/band','/en/products/band/image']){
 let calls=0;
 assert.equal((await productPage(req(path,''),{env,fetchImpl:()=>calls++})).status,401);
 assert.equal((await productPage(req(path),{env:{...env,RAILWAY_PUBLIC_DOMAIN:'example.invalid'},fetchImpl:()=>calls++})).status,401);
 assert.equal(calls,0);
 };
});
test('catalog uses live projection, links and safe text rather than fixture prices',async()=>{
 const r=await productPage(req('/collection'),{env,fetchImpl:mock(catalog,'/collection')});assert.equal(r.status,200);assert.match(r.headers.get('x-robots-tag'),/noindex/);assert.match(r.headers.get('cache-control'),/no-store/);
 const h=await r.text();assert.match(h,/Band &lt;special&gt;/);assert.match(h,/USD 20.00 – USD 21.00/);assert.match(h,/href="\/en\/products\/band"/);assert.match(h,/src="\/en\/products\/band\/image\?size=small"/);assert.match(h,/In stock/);assert.ok(!h.includes(env.PRODUCT_READ_TOKEN)&&!h.includes('99800'));
});
test('browse passes query unchanged, renders escaped filters, clear action and empty state',async()=>{
 const path='/browse?q=%3Ctest%3E&stock=available';const r=await productPage(req(path),{env,fetchImpl:mock({...catalog,list:[],filters:{q:'<test>',category:'',sort:'name',stock:'available'},categories:['Wearables'],total:0},path)});
 assert.equal(r.status,200);const h=await r.text();assert.match(h,/action="\/browse"/);assert.match(h,/value="&lt;test&gt;"/);assert.match(h,/No products found/);assert.match(h,/Clear filters/);
});
test('product page keeps SEO metadata, live variant details and disabled commerce',async()=>{
 const r=await productPage(req('/en/products/band'),{env,fetchImpl:mock(detail,'/en/products/band')});assert.equal(r.status,200);const h=await r.text();assert.match(h,/data-revision="4"/);assert.match(h,/<title>Band title<\/title>/);assert.match(h,/rel="canonical" href="https:\/\/preview.invalid\/en\/products\/band"/);assert.match(h,/BAND-S/);assert.match(h,/USD 20.00/);assert.match(h,/Checkout disabled/);assert.match(h,/Product image unavailable/);assert.doesNotMatch(h,/property="og:image"/);assert.match(h,/<h3>Fit details<\/h3>/);
});
test('failed or missing catalog does not fall back to bundled merchandise; redirect remains local',async()=>{
 for(const status of [404,503])assert.equal((await productPage(req('/collection'),{env,fetchImpl:async()=>new Response('',{status})})).status,status);
 const good=await productPage(req('/en/products/old'),{env,fetchImpl:mock({redirect:'/en/products/band'},'/en/products/old')});assert.equal(good.status,308);
 const bad=await productPage(req('/en/products/old'),{env,fetchImpl:mock({redirect:'//external.invalid'},'/en/products/old')});assert.equal(bad.status,503);
 assert.equal((await productPage(req('/en/products/old'),{env,fetchImpl:mock({gone:true},'/en/products/old')})).status,410);
 assert.equal((await productPage(req('/collection'),{env:{...env,PRODUCT_ADMIN_URL:'https://external.invalid'},fetchImpl:()=>{throw Error('Must not read');}})).status,503);
});
test('responsive primary images select only approved derivative size and format; invalid requests fail',async()=>{
 const image={alt:'Approved product photograph',files:{'400.webp':Buffer.from('small').toString('base64'),'960.webp':Buffer.from('large').toString('base64'),'400.avif':Buffer.from('avif').toString('base64')}};
 const path='/en/products/band';const fetchImpl=mock({...detail,image},path);
 const r=await productPage(req(path),{env,fetchImpl});const html=await r.text();
 assert.match(html,/format=webp&amp;size=small 400w/);assert.match(html,/format=webp 960w/);assert.match(html,/format=avif 400w/);assert.match(html,/property="og:image"/);assert.doesNotMatch(html,/data:image\/avif;base64/);
 const small=await productPage(req(path+'/image?size=small'),{env,fetchImpl});assert.equal(small.headers.get('content-type'),'image/webp');assert.equal(await small.text(),'small');
 const large=await productPage(req(path+'/image'),{env,fetchImpl});assert.equal(await large.text(),'large');
 const avif=await productPage(req(path+'/image?format=avif'),{env,fetchImpl});assert.equal(avif.headers.get('content-type'),'image/avif');assert.equal(await avif.text(),'avif');
 for(const qs of ['?format=svg','?size=oversized','?size=small&size=large'])assert.equal((await productPage(req(path+'/image'+qs),{env,fetchImpl})).status,404);
});
test('home catalog only reads approved catalog after private authentication and fails closed',async()=>{
 const {homeCatalog}=await import('../lib/private-product-client.mjs');let hits=0;
 const fetchImpl=async(...args)=>{hits++;return mock(catalog,'/collection')(...args);};
 assert.deepEqual(await homeCatalog('',{env,fetchImpl}),{state:'protected',products:[]});assert.equal(hits,0);
 const output=await homeCatalog(authorization,{env,fetchImpl});assert.equal(output.state,'ready');assert.equal(output.products[0].name,'Band <special>');assert.equal(hits,1);
 assert.deepEqual(await homeCatalog(authorization,{env,fetchImpl:async()=>new Response('',{status:503})}),{state:'unavailable',products:[]});
 assert.deepEqual(await homeCatalog(authorization,{env,fetchImpl:async()=>Response.json({...catalog,list:[{...catalog.list[0],path:'//evil.invalid'}]})}),{state:'unavailable',products:[]});
});

test('selected variant uses native price, scoped gallery and revision-bound derivative URL',async()=>{
 const base='/en/products/band',primary={alt:'Primary photo',files:{'400.webp':Buffer.from('front').toString('base64')}};
 const side={alt:'Large side',files:{'400.webp':Buffer.from('side').toString('base64')}};
 const data={...detail,page:{...detail.page,variants:[...detail.page.variants,{name:'Large',sku:'BAND-L',productID:'var_2'}]},
  prices:{...detail.prices,var_2:{amount:2500,available:0}},image:primary,primaryMedia:0,selectedMedia:0,
  gallery:[{index:0,role:'primary',alt:'Primary photo'},{index:1,role:'detail',alt:'Small side',variant:'var_1'},{index:2,role:'detail',alt:'Large side',variant:'var_2'}]};
 let calls=[];
 const fetchImpl=async url=>{
  const path=url.searchParams.get('path');calls.push(path);
  if(path===base)return Response.json(data);
  if(path===base+'?media=2&revision=4')return Response.json({...data,image:side,selectedMedia:2});
  if(path===base+'?media=1&revision=4')return Response.json({...data,image:{...side,alt:'Small side'},selectedMedia:1});
  return new Response('',{status:404});
 };
 const result=await productPage(req(base+'?variant=var_2'),{env,fetchImpl});
 assert.equal(result.status,200);
 const h=await result.text();
 assert.match(h,/<strong>Large<\/strong><p class="price">USD 25.00<\/p><p>Out of stock/);
 assert.match(h,/alt="Large side" src="\/en\/products\/band\/image\?media=2&amp;revision=4"/);
 assert.match(h,/href="\/en\/products\/band\?variant=var_2&amp;media=2" aria-current="true"/);
 assert.doesNotMatch(h,/Small side/);
 assert.match(h,/property="og:image" content="https:\/\/preview.invalid\/en\/products\/band\/image"/);
 assert.match(h,/Checkout disabled/);
 assert.deepEqual(calls,[base,base+'?media=2&revision=4']);
 const img=await productPage(req(base+'/image?media=2&revision=4&size=small'),{env,fetchImpl});
 assert.equal(img.status,200);assert.equal(await img.text(),'side');
 const defaultView=await productPage(req(base+'?variant=var_2&media=0'),{env,fetchImpl});assert.match(await defaultView.text(),/alt="Primary photo"/);
 for(const q of ['?variant=nope','?variant=var_2&media=1','?variant=var_2&variant=var_1','?media=20','?media=0&media=1'])
  assert.equal((await productPage(req(base+q),{env,fetchImpl})).status,404);
 let invalidCalls=0;
 for(const q of ['?media=2','?revision=4','?media=20&revision=4','?media=2&revision=4&asset=private'])
  assert.equal((await productPage(req(base+'/image'+q),{env,fetchImpl:()=>invalidCalls++})).status,404);
 assert.equal(invalidCalls,0);
 assert.equal((await productPage(req(base+'/image?media=2&revision=3'),{env,fetchImpl})).status,404);
 const mismatch=await productPage(req(base+'?variant=var_2'),{env,fetchImpl:async url=>Response.json(url.searchParams.get('path')===base?data:{...data,image:side,selectedMedia:2,revision:5})});
 assert.equal(mismatch.status,503);
});
