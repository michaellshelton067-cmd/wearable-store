import test from 'node:test';
import assert from 'node:assert/strict';
import {checkoutTotals,refundableAmount} from '../src/checkout-totals.mjs';
const lines=[{unitPriceCents:12345,quantity:2}];
test('integer checkout totals',()=>assert.deepEqual(checkoutTotals({lines,shippingCents:500,taxCents:1000}),{subtotalCents:24690,shippingCents:500,taxCents:1000,totalCents:26190}));
test('missing shipping or tax fails closed',()=>{assert.throws(()=>checkoutTotals({lines,taxCents:0}));assert.throws(()=>checkoutTotals({lines,shippingCents:0}));});
test('invalid quantities and overflow rejected',()=>{for(const quantity of [0,-1,1.5,Number.MAX_SAFE_INTEGER])assert.throws(()=>checkoutTotals({lines:[{unitPriceCents:12345,quantity}],shippingCents:0,taxCents:0}));});
test('partial and final refund',()=>{assert.deepEqual(refundableAmount({capturedCents:1000,refundedCents:200,requestedCents:300}),{refundCents:300,remainingCents:500});assert.equal(refundableAmount({capturedCents:1000,refundedCents:500,requestedCents:500}).remainingCents,0);});
test('invalid refunds rejected',()=>{for(const requestedCents of [0,-1,801,1.5])assert.throws(()=>refundableAmount({capturedCents:1000,refundedCents:200,requestedCents}));});
