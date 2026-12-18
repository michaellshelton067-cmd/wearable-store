import test from 'node:test';
import assert from 'node:assert/strict';
import {paymentOperationIdentity as identity} from '../src/payment-intent-identity.mjs';
const fixture={orderId:'order-fixture',operationId:'operation-fixture',operation:'capture',amountCents:1000,currency:'usd'};
test('retry identity is deterministic',()=>assert.deepEqual(identity(fixture),identity({...fixture})));
test('changed amount preserves operation key but changes fingerprint',()=>{const a=identity(fixture),b=identity({...fixture,amountCents:2000});assert.equal(a.idempotencyKey,b.idempotencyKey);assert.notEqual(a.requestFingerprint,b.requestFingerprint);});
test('separate operations have separate keys',()=>assert.notEqual(identity(fixture).idempotencyKey,identity({...fixture,operation:'refund'}).idempotencyKey));
test('invalid payment inputs rejected',()=>{for(const amountCents of [0,-1,1.5,NaN])assert.throws(()=>identity({...fixture,amountCents}));assert.throws(()=>identity({...fixture,currency:'eur'}));});
