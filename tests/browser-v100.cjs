const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({headless:true});
 try{
 const page=await browser.newPage({acceptDownloads:true});const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('http://127.0.0.1:4174/');
 await page.locator('#token').fill(process.env.TEST_TOKEN);await page.locator('#connect').click();
 await page.locator('#workspace').waitFor({state:'visible'});
 assert.equal(await page.locator('#rows tr').count(),48);
 const sku=await page.locator('#rows tr').first().locator('td').first().textContent();
 await page.locator('#search').fill(sku);assert.equal(await page.locator('#rows tr').count(),1);await page.locator('#search').fill('');
 async function form(kindSelector,kind,fields,formSelector,resultSelector,expected){
  await page.locator(kindSelector).selectOption(kind);
  for(const [k,v] of Object.entries(fields)){const el=page.locator(formSelector+' [name="'+k+'"]');if(await el.evaluate(e=>e.tagName==='SELECT'))await el.selectOption(String(v));else await el.fill(String(v));}
  await page.locator(formSelector+' button:not([type]), '+formSelector+' button[type=submit]').first().click();
  await page.locator(resultSelector).getByText(expected,{exact:false}).waitFor();
 }
 await form('#intel-rule-kind','pricing',{cost_cents:10000,shipping_cents:0,fee_bps:300,target_margin_bps:2000,minimum_cents:0,maximum_cents:20000},'#intel-rule-form','#intel-rule-result','12988');
 await form('#intel-rule-kind','marketing',{trigger:'cart_reminder',consent:'withdrawn',converted:'false',age_hours:48},'#intel-rule-form','#intel-rule-result','consent_not_granted');
 await form('#enterprise-kind','procurement',{sku,on_hand:1,target_units:10,inbound_units:2,supplier_units:5,unit_cost_cents:1000,budget_cents:3000},'#enterprise-form','#enterprise-result','"proposed_units": 3');
 await form('#enterprise-kind','support',{reference:'BROWSER-CASE',category:'returns',summary:'Synthetic browser review'},'#enterprise-form','#enterprise-result','BROWSER-CASE');
 await form('#enterprise-kind','support-update',{reference:'BROWSER-CASE',revision:0,state:'closed'},'#enterprise-form','#enterprise-result','"state": "closed"');
 await page.locator('#enterprise-assistant').click();await page.locator('#enterprise-assistant-result').getByText('rules-based-assistant',{exact:false}).waitFor();
 assert.equal(await page.locator('#enterprise-feed').isDisabled(),true);
 for(const [id,name] of [['export-merchant','merchant-review.csv'],['export-snapshot','catalog-editorial-snapshot.json']]){const p=page.waitForEvent('download');await page.locator('#'+id).click();assert.equal((await p).suggestedFilename(),name);}
 assert.deepEqual(errors,[]);
 console.log('PASS: browser catalog, pricing, consent, procurement, support, assistant and exports');
 const viewer=await browser.newPage();await viewer.goto('http://127.0.0.1:4174/');await viewer.locator('#token').fill(process.env.TEST_VIEWER);await viewer.locator('#connect').click();await viewer.locator('#workspace').waitFor({state:'visible'});assert.equal(await viewer.locator('#enterprise').isVisible(),false);assert.equal(await viewer.locator('#intelligence').isVisible(),false);assert.equal(await viewer.locator('#operations').isVisible(),true);
 console.log('PASS: browser role isolation across enterprise and intelligence');
 const store=await browser.newPage();const storeErrors=[];store.on('pageerror',e=>storeErrors.push(e.message));
 await store.goto('http://127.0.0.1:3000/');
 assert.equal(await store.locator('article.product').count(),6);
 await store.locator('input[name=q]').fill('deep rose');await store.locator('select[name=size]').selectOption('6');await store.getByRole('button',{name:'Apply filters'}).click();await store.locator('article.product').first().waitFor();await store.waitForFunction(()=>document.querySelectorAll('article.product').length===1);
 await store.locator('article.product a').click();await store.getByRole('heading',{name:'Deep Rose',exact:true}).waitFor();
 assert.equal(await store.getByRole('button',{name:'Add to draft cart'}).isDisabled(),true);
 await store.getByRole('button',{name:'6',exact:true}).click();await store.getByRole('button',{name:'Add to draft cart'}).click();await store.getByText('Added to draft cart. No order placed.').waitFor();
 await store.getByRole('link',{name:'Draft cart'}).click();await store.getByText('Size 6 · Quantity 1',{exact:false}).waitFor();assert.equal(await store.getByRole('button',{name:'Checkout unavailable'}).isDisabled(),true);
 await store.reload();await store.getByText('Size 6 · Quantity 1',{exact:false}).waitFor();await store.getByRole('button',{name:'Clear draft'}).click();await store.getByText('No variants in your draft.').waitFor();
 assert.deepEqual(storeErrors,[]);
 console.log('PASS: browser search, product selection, server quote, local cart persistence, clearing and disabled checkout');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
