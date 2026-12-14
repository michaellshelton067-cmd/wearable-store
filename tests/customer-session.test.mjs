import test from 'node:test';
import assert from 'node:assert/strict';
import {newCustomerSession,authenticateCustomerSession} from '../src/customer-session.mjs';
test('opaque session token is unique and stored only as hash',()=>{const a=newCustomerSession({customerId:'fixture'}),b=newCustomerSession({customerId:'fixture'});assert.notEqual(a.token,b.token);assert.notEqual(a.token,a.record.tokenHash);assert.equal(a.record.token,undefined);});
test('valid session returns only customer identity',async()=>{const {token,record}=newCustomerSession({customerId:'fixture',now:1000});assert.deepEqual(await authenticateCustomerSession({token,now:2000},{findSession:async()=>record}),{customerId:'fixture'});});
test('expired revoked and mismatched sessions rejected',async()=>{const {token,record}=newCustomerSession({customerId:'fixture',now:1000});for(const r of [{...record,expiresAt:2000},{...record,revokedAt:1500},{...record,tokenHash:'wrong'},null])await assert.rejects(()=>authenticateCustomerSession({token,now:2000},{findSession:async()=>r}));});
