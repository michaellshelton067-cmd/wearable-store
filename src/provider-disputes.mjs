import {ensure} from './payment-staff.mjs';
const identifier=s=>typeof s==='string'&&/^[A-Za-z0-9_-]{1,100}$/.test(s);
const stripeStates={needs_response:'response',warning_needs_response:'response',warning_under_review:'review',under_review:'review',
 won:'won',lost:'lost',warning_closed:'closed',prevented:'closed'};
export function disputeAdapter(st,pp){
 return {
  async readDispute(provider,reference){
   ensure(identifier(reference)&&['stripe','paypal'].includes(provider));
   const stripe=provider==='stripe';
   const d=stripe?await st('/disputes/'+reference):await pp('/v1/customer/disputes/'+reference);
   if(stripe)ensure(d.livemode===false&&d.id===reference&&reference.startsWith('dp_'));
   else ensure(d.dispute_id===reference&&d.disputed_transactions?.length===1&&/^\d{1,6}(\.\d{1,2})?$/.test(d.dispute_amount?.value));
   const amount=stripe?d.amount:Math.round(Number(d.dispute_amount.value)*100);
   const currency=stripe?d.currency:d.dispute_amount.currency_code?.toLowerCase();
   const capture=stripe?d.charge:d.disputed_transactions[0].seller_transaction_id;
   const outcome=d.dispute_outcome?.outcome_code;
   const state=stripe?stripeStates[d.status]:d.status==='RESOLVED'?
    (outcome==='RESOLVED_SELLER_FAVOUR'?'won':outcome==='RESOLVED_BUYER_FAVOUR'?'lost':'closed'):
    d.status==='WAITING_FOR_SELLER_RESPONSE'?'response':['OPEN','UNDER_REVIEW','WAITING_FOR_BUYER_RESPONSE'].includes(d.status)?'review':null;
   const due=stripe?d.evidence_details?.due_by:d.seller_response_due_date;
   const deadline=due?new Date(stripe?due*1000:due):null;
   ensure(identifier(capture)&&Number.isSafeInteger(amount)&&amount>0&&currency==='usd'&&state&&(!deadline||Number.isFinite(+deadline)));
   return {amount,currency,capture,state,deadline,reason:/^[A-Za-z_]{1,64}$/.test(d.reason||'')?d.reason.toLowerCase():'other'};
  },
  async submitReceipt(item){
   ensure(item.provider==='stripe'&&identifier(item.reference)&&/^file_[a-zA-Z0-9]+$/.test(item.receipt));
   const file=await st('/files/'+item.receipt);
   ensure(file.id===item.receipt&&file.purpose==='dispute_evidence'&&file.size>0&&file.size<=5000000&&['pdf','png','jpg','jpeg'].includes(file.type));
   const d=await st('/disputes/'+item.reference,{'evidence[receipt]':item.receipt,submit:'true'},'evidence-'+item.id);
   ensure(d.id===item.reference&&d.livemode===false&&d.evidence?.receipt===item.receipt&&d.evidence_details?.submission_count>0);
  }
 };
}
