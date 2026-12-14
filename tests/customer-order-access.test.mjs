import test from 'node:test';
import assert from 'node:assert/strict';
import {customerOrderStatus} from '../src/customer-order-access.mjs';
const order={id:'order1',customerId:'customer1',status:'shipped',trackingNumber:'fixture',carrier:'fixture',privateNote:'private'};
test('owner receives minimal order projection',async()=>{const result=await customerOrderStatus({customerId:'customer1',orderId:'order1'},{findOwnedOrder:async()=>order});assert.equal(result.trackingNumber,'fixture');assert.equal(result.privateNote,undefined);});
test('cross customer and missing orders rejected',async()=>{await assert.rejects(()=>customerOrderStatus({customerId:'customer2',orderId:'order1'},{findOwnedOrder:async()=>order}));await assert.rejects(()=>customerOrderStatus({customerId:'customer1',orderId:'order1'},{findOwnedOrder:async()=>null}));});
test('unshipped order does not expose tracking',async()=>{const result=await customerOrderStatus({customerId:'customer1',orderId:'order1'},{findOwnedOrder:async()=>({...order,status:'paid'})});assert.equal(result.trackingNumber,null);});
