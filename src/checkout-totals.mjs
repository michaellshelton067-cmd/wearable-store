function cents(value,name){if(!Number.isSafeInteger(value)||value<0)throw new RangeError(name+' must be nonnegative safe integer cents');return value;}
export function checkoutTotals({lines,shippingCents,taxCents}){
 if(!Array.isArray(lines)||!lines.length)throw new RangeError('Cart is empty');
 const subtotalCents=lines.reduce((sum,line)=>{
  if(!Number.isSafeInteger(line.quantity)||line.quantity<1)throw new RangeError('Invalid quantity');
  return cents(sum+cents(cents(line.unitPriceCents,'Unit price')*line.quantity,'Line total'),'Subtotal');
 },0);
 const shipping=cents(shippingCents,'Verified shipping');
 const tax=cents(taxCents,'Verified tax');
 return {subtotalCents,shippingCents:shipping,taxCents:tax,totalCents:cents(subtotalCents+shipping+tax,'Total')};
}
export function refundableAmount({capturedCents,refundedCents,requestedCents}){
 const captured=cents(capturedCents,'Captured');
 const refunded=cents(refundedCents,'Refunded');
 const requested=cents(requestedCents,'Requested');
 if(refunded>captured||requested===0||requested>captured-refunded)throw new RangeError('Invalid refund amount');
 return {refundCents:requested,remainingCents:captured-refunded-requested};
}
