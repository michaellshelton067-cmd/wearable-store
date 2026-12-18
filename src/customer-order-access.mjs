export async function customerOrderStatus({customerId,orderId},repository){
 if(typeof customerId!=='string'||!customerId.trim()||typeof orderId!=='string'||!orderId.trim()||customerId.length>128||orderId.length>128)throw Error('Order unavailable');
 const order=await repository.findOwnedOrder({customerId,orderId});
 if(!order||order.customerId!==customerId||order.id!==orderId)throw Error('Order unavailable');
 if(!['awaiting_payment','paid','processing','shipped','delivered','cancelled','refunded'].includes(order.status))throw Error('Order unavailable');
 return {id:order.id,status:order.status,trackingNumber:['shipped','delivered'].includes(order.status)?order.trackingNumber??null:null,carrier:['shipped','delivered'].includes(order.status)?order.carrier??null:null};
}
