import test from 'node:test';
import assert from 'node:assert/strict';
import {manualEnabled,validateMethods,chooseManual} from '../src/manual-methods.mjs';

const methods=['bank','check','cod'].map(id=>({id,icon:id,title:id,description:'',instructions:'Test only',enabled:true}));
test('manual gateway configuration rejects duplicates, unknown methods, markup and missing instructions',()=>{
 assert.deepEqual(validateMethods(methods),methods);
 for(const delta of [{id:'custom'},{id:'check'},{instructions:' '},{icon:'script'},{title:'<html>'},{instructions:'1234567891234567'},{enabled:'true'}])
  assert.throws(()=>validateMethods([{...methods[0],...delta},...methods.slice(1)]));
});
test('manual choices require explicit private sandbox gates and a native unpaid order',async()=>{
 const env={CUSTOMER_AUTH_ENABLED:'true',PAYMENTS_SANDBOX_ENABLED:'true',CHECKOUT_SANDBOX_ENABLED:'true',PAYMENT_SETTINGS_SOURCE:'admin'};
 assert.ok(manualEnabled(env));
 for(const k of Object.keys(env))assert.ok(!manualEnabled({...env,[k]:''}));
 assert.ok(!manualEnabled({...env,RAILWAY_PUBLIC_DOMAIN:'public'}));
 const order={id:'order_test',number:25,status:'pending',payment:'not_paid',fulfillment:'not_fulfilled'};
 for(const delta of [{id:'fake'},{payment:'captured'},{payment:'authorized'},{status:'canceled'},{fulfillment:'fulfilled'}])
  await assert.rejects(chooseManual({},'owner',{...order,...delta},'bank',1),/Order unavailable/);
});
