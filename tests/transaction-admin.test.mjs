import assert from 'node:assert/strict';
import test from 'node:test';
import {filters,csv} from '../src/transaction-admin.mjs';
import {canAccess} from '../src/admin-runtime.mjs';

test('payment search allows read-only browsing without granting payment actions',()=>{
 const root='/api/admin/payments/transactions/';
 assert.ok(canAccess('reader','POST',root+'search'));
 for(const action of ['export','id/verify'])assert.equal(canAccess('reader','POST',root+action),false);
 assert.deepEqual(filters({page:2,query:'pi_ABC',provider:'stripe'}),['pi_abc','stripe','',25]);
 for(const args of [{query:'%'},{page:0},{page:1.5},{provider:'other'},{state:'any'}])
  assert.throws(()=>filters(args));
});
test('page exports contain fixed fields and protect spreadsheet cells',()=>{
 const result=csv([{id:'id',provider:'stripe',state:' =formula',amount:1234,updated_at:'date',secret:'omitted'}]);
 assert.match(result,/"' =formula"/);
 assert.doesNotMatch(result,/omitted/);
});
