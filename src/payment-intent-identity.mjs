import {createHash} from 'node:crypto';
export function paymentOperationIdentity({orderId,operationId,operation,amountCents,currency}){
 for(const value of [orderId,operationId])if(typeof value!=='string'||!value.trim()||value.length>128)throw new TypeError('Invalid operation identity');
 if(!['capture','refund','authorize'].includes(operation))throw new TypeError('Invalid operation');
 if(!Number.isSafeInteger(amountCents)||amountCents<=0||currency!=='usd')throw new RangeError('Invalid payment amount or currency');
 const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
 return {idempotencyKey:hash([orderId,operationId,operation]),requestFingerprint:hash([orderId,operationId,operation,amountCents,currency])};
}
