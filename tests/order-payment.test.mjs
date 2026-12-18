import test from 'node:test';
import assert from 'node:assert/strict';
import {orderCents,orderMode} from '../src/order-payment.mjs';

test('only an eligible native USD order can supply the sandbox amount',()=>{
 const order={id:'order_demo',number:4,total:12.34,currency:'usd',status:'pending',payment:'not_paid',fulfillment:'not_fulfilled'};
 assert.equal(orderCents(order),1234);
 for(const patch of [{currency:'eur'},{total:1.005},{total:0},{total:-1},{status:'canceled'},{payment:'authorized'},{fulfillment:'fulfilled'},{number:null}])
  assert.throws(()=>orderCents({...order,...patch}));
});
test('order payment requires managed sandbox mode and explicit order opt-in',()=>{
 const flags={PAYMENT_SETTINGS_SOURCE:'admin',PAYMENTS_SANDBOX_ENABLED:'true',CHECKOUT_SANDBOX_ENABLED:'true',CUSTOMER_AUTH_ENABLED:'true',ORDER_PAYMENT_SANDBOX_ENABLED:'true'};
 assert.equal(orderMode(flags),true);
 for(const key of Object.keys(flags))assert.equal(orderMode({...flags,[key]:undefined}),false);
});
