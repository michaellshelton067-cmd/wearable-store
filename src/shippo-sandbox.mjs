export function shippoSandbox({token,fetchImpl=fetch,clock=Date.now}){
 if(typeof token!=='string'||!token.startsWith('shippo_test_'))throw Error('Shippo test token required');
 async function request(path,body){
  const response=await fetchImpl('https://api.goshippo.com/'+path,{method:body?'POST':'GET',headers:{Authorization:'ShippoToken '+token,'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{}),redirect:'error',cache:'no-store',signal:AbortSignal.timeout(20000)});
  if(!response.ok)throw Error('Shippo request failed: '+response.status);
  return response.json();
 }
 const cents=value=>{if(typeof value!=='string'||!/^\d+(\.\d{1,2})?$/.test(value))throw Error('Invalid rate');const [whole,fraction='']=value.split('.');const n=Number(whole)*100+Number(fraction.padEnd(2,'0'));if(!Number.isSafeInteger(n))throw Error('Invalid rate');return n;};
 return {
  async rates({origin,destination,parcels}){
   if(origin?.country!=='US'||destination?.country!=='US'||!Array.isArray(parcels)||!parcels.length)throw Error('US shipment details required');
   const result=await request('shipments/',{address_from:origin,address_to:destination,parcels,async:false});
   if(result.test!==true||!Array.isArray(result.rates))throw Error('Invalid sandbox shipment');
   return result.rates.filter(r=>r.currency==='USD'&&typeof r.object_id==='string').map(r=>({currency:'usd',amountCents:cents(r.amount),reference:r.object_id,carrier:r.provider,service:r.servicelevel?.name,estimatedDays:r.estimated_days??null,expiresAt:clock()+300000}));
  },
  async label({rateId}){
   if(typeof rateId!=='string'||! /^[a-f0-9]{32}$/i.test(rateId))throw Error('Invalid rate ID');
   const result=await request('transactions/',{rate:rateId,label_file_type:'PDF',async:false});
   if(result.test!==true||result.status!=='SUCCESS')throw Error('Sandbox label unavailable');
   return {id:result.object_id,labelUrl:result.label_url,trackingNumber:result.tracking_number};
  },
  async track({carrier,trackingNumber}){
   if(!/^[a-z0-9_]+$/i.test(carrier)||! /^[a-z0-9-]+$/i.test(trackingNumber))throw Error('Invalid tracking details');
   return request('tracks/'+encodeURIComponent(carrier)+'/'+encodeURIComponent(trackingNumber));
  }
 };
}
