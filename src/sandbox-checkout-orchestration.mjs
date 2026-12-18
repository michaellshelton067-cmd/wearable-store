import {requestCheckoutQuotes} from './checkout-provider-adapters.mjs';
import {paymentOperationIdentity} from './payment-intent-identity.mjs';
export async function prepareSandboxCheckout({orderId,operationId,cart,destination},{loadTrustedCart,shippingProvider,taxProvider,paymentProvider}){
 if(process.env.CHECKOUT_SANDBOX_ENABLED!=='true')throw Error('Sandbox checkout disabled');
 const lines=await loadTrustedCart(cart);
 const quote=await requestCheckoutQuotes({lines,destination,shippingProvider,taxProvider});
 if(quote.expiresAt<=Date.now())throw Error('Quote expired');
 const {idempotencyKey}=paymentOperationIdentity({orderId,operationId,operation:'authorize',amountCents:quote.totals.totalCents,currency:'usd'});
 const payment=await paymentProvider.createIntent({amountCents:quote.totals.totalCents,idempotencyKey});
 return {sandbox:true,orderId,quote,payment,orderConfirmed:false};
}
