import test from 'node:test';
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {verifyStripeSandboxEvent as verify} from '../src/stripe-webhook-verification.mjs';
const secret='whsec_fixture',now=1000000;
function fixture(event={id:'evt_fixture',type:'payment_intent.succeeded',livemode:false},t=1000){const rawBody=JSON.stringify(event);return {rawBody,secret,now,signature:'t='+t+',v1='+createHmac('sha256',secret).update(t+'.'+rawBody).digest('hex')};}
test('valid sandbox event accepted',()=>assert.equal(verify(fixture()).id,'evt_fixture'));
test('tampering rejected',()=>assert.throws(()=>verify({...fixture(),rawBody:'{}'})));
test('expired event rejected',()=>assert.throws(()=>verify(fixture(undefined,600))));
test('live event rejected',()=>assert.throws(()=>verify(fixture({id:'evt_fixture',type:'payment_intent.succeeded',livemode:true}))));
