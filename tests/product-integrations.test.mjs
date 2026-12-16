import test from 'node:test';
import assert from 'node:assert/strict';
import {externalReports} from '../src/product-integrations.mjs';
test('disabled reports send nothing and controlled reads preserve missing versus zero',async()=>{
  const calls=[];
  const send=async(url,options)=>{
    calls.push(url);
    assert.equal(options.redirect,'error');
    const data=url.includes('searchAnalytics')?{rows:[{clicks:0,impressions:4,ctr:0}]}:
      url.includes('chromeuxreport')?{record:{metrics:{cumulative_layout_shift:{percentiles:{p75:'0.00'}}}}}:
      url.includes('merchantapi')?{results:[{productView:{aggregatedReportingContextStatus:'ELIGIBLE'}}]}:{};
    return Response.json(data);
  };
  assert.equal((await externalReports('x',{env:{},send})).source,'disabled');
  assert.equal(calls.length,0);
  const env={PRODUCT_EXTERNAL_READS:'enabled',PRODUCT_REPORT_TARGETS:JSON.stringify({x:{url:'https://example.org/tea',offer:'tea'}}),
    PRODUCT_VERIFIED_HOST:'example.org',PRODUCT_SEARCH_READ_TOKEN:'fixture',PRODUCT_CRUX_KEY:'fixture',
    PRODUCT_MERCHANT_TOKEN:'fixture',PRODUCT_MERCHANT_ACCOUNT:'123'};
  const data=await externalReports('x',{env,send});
  assert.equal(data.source,'test fixture');
  assert.equal(data.search.current.clicks,0);
  assert.equal(data.search.current.position,null);
  assert.equal(data.field.inpMs,null);
  assert.equal(data.field.cls,0);
  assert.equal(data.merchant,'ELIGIBLE');
  assert.equal(data.indexing,null);
  assert.equal(calls.length,5);
  env.PRODUCT_VERIFIED_HOST='other.example.org';
  await assert.rejects(externalReports('x',{env,send}),/Unapproved/);
});
