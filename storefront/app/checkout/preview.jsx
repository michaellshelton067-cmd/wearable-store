'use client';
import {SandboxPayment} from './payment.jsx';
import {useEffect,useState} from 'react';
import {quote,priceLabel} from '../../lib/catalog.mjs';
const storageKey='ring-edit-draft-v1';
export default function CheckoutPreview({sandbox=false}){
 const [postal,setPostal]=useState(''),[state,setState]=useState(''),[cart,setCart]=useState([]),[status,setStatus]=useState('');
 useEffect(()=>{try{const items=JSON.parse(localStorage.getItem(storageKey)||'[]');if(!Array.isArray(items))throw Error('Invalid cart');if(items.length)quote(items);setCart(items);}catch{setStatus('Unable to load draft cart.');}},[]);
 function change(index,qty){try{const next=cart.map((line,i)=>i===index?{...line,qty}:line).filter(line=>line.qty>0);if(next.length)quote(next);localStorage.setItem(storageKey,JSON.stringify(next));setCart(next);setStatus('Draft cart updated.');}catch{setStatus('Unable to update draft cart.');}}
 let summary=null;try{if(cart.length)summary=quote(cart);}catch{}
 const [serverQuote,setServerQuote]=useState(null),[busy,setBusy]=useState(false);
 const [city,setCity]=useState(''),[street1,setStreet]=useState('');
 const [notice,setNotice]=useState('');
 const fingerprint=JSON.stringify([cart,state,postal,city,street1]);
 const currentQuote=serverQuote?.fingerprint===fingerprint?serverQuote.result:null;
 const valid=/^\d{5}(-\d{4})?$/.test(postal)&&/^[A-Z]{2}$/.test(state);
 useEffect(()=>{
  const expires=serverQuote?.result?.expires_at;
  if(!expires)return;
  const timer=setTimeout(()=>{setServerQuote(null);setNotice('Sandbox rates expired. Request a new quote.');},Math.max(0,expires-Date.now()));
  return ()=>clearTimeout(timer);
 },[serverQuote]);
 async function validateCheckout(requestSandboxRates){
  setBusy(true);setServerQuote(null);setNotice('');
  try{
   const destination={country:'US',state,postalCode:postal};
   if(requestSandboxRates)Object.assign(destination,{city,street1});
   const response=await fetch('/api/checkout/preview',{
    method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({items:cart,destination,requestSandboxRates}),signal:AbortSignal.timeout(45000)
   });
   if(!response.ok){
    setNotice(response.status===401?'Sign in to request sandbox rates.':
     response.status===429?'Quote limit reached. Try again in 15 minutes.':
     'No quote available. Check your destination and draft prices.');
    return;
   }
   setServerQuote({fingerprint,result:await response.json()});
  }catch{setNotice('Server validation unavailable. No order placed.');}
  finally{setBusy(false);}
 }
 const rate=currentQuote?.shipping_options[0];
 return <div style={{display:'grid',gap:'1.5rem',maxWidth:640}}>
  <section><h2>Your draft cart</h2>
   {cart.length?cart.map((line,i)=><article key={line.id+':'+line.size+':'+i}>
    <p>{line.id} · Size {line.size} · Quantity {line.qty}</p>
    <button type="button" disabled={line.qty>=9} onClick={()=>change(i,line.qty+1)}>Increase</button>{' '}
    <button type="button" disabled={line.qty<=1} onClick={()=>change(i,line.qty-1)}>Decrease</button>{' '}
    <button type="button" onClick={()=>change(i,0)}>Remove</button>
   </article>):<p>Your draft cart is empty.</p>}
   <p role="status">{status}</p>
  </section>
  <section><h2>Delivery destination</h2><p>United States · USD</p>
   <label>State code <input value={state} maxLength={2} onChange={e=>setState(e.target.value.toUpperCase())} autoComplete="address-level1"/></label>
   <p><label>ZIP code <input value={postal} onChange={e=>setPostal(e.target.value)} autoComplete="postal-code" inputMode="numeric" maxLength={10}/></label></p>
   {!valid&&<p>Enter a two-letter state code and ZIP code.</p>}
   {sandbox&&<fieldset><legend>Optional sandbox quote</legend>
    <p>Use a synthetic US address. Requesting rates sends the address to Shippo and Stripe Tax test services. Sign in first.</p>
    <label>Test street address <input value={street1} maxLength={100} autoComplete="off" onChange={e=>setStreet(e.target.value)}/></label>
    <p><label>Test city <input value={city} maxLength={100} autoComplete="off" onChange={e=>setCity(e.target.value)}/></label></p>
    <button type="button" disabled={!valid||!cart.length||!street1.trim()||!city.trim()||busy} onClick={()=>validateCheckout(true)}>Request sandbox rates</button>
   </fieldset>}
  </section>
  <section><h2>Order summary</h2>
   <dl><dt>Reference subtotal</dt><dd>{summary?priceLabel(summary.reference_subtotal_cents):'-'}</dd>
    {currentQuote?.draft_subtotal_cents!=null&&<>
     <dt>{currentQuote.lines.some(line=>line.price_basis==='reference')?'Draft subtotal including reference prices':'Draft subtotal'}</dt>
     <dd>{priceLabel(currentQuote.draft_subtotal_cents)}</dd>
    </>}
    <dt>Shipping</dt><dd>{rate?rate.carrier+' '+rate.service+' '+priceLabel(currentQuote.shipping_cents):'Not quoted'}</dd>
    <dt>Tax</dt><dd>{rate?priceLabel(currentQuote.tax_cents):'Not quoted'}</dd>
    <dt>{rate?'Sandbox total':'Total'}</dt><dd>{rate?priceLabel(currentQuote.total_cents):'Unavailable'}</dd>
   </dl>
   <button type="button" className="button" disabled={!valid||!cart.length||busy} onClick={()=>validateCheckout(false)}>
    {busy?'Validating...':'Validate draft checkout'}
   </button>
   <p role="status">{notice||(currentQuote?'Draft validated. Commercial pricing and inventory remain unverified.':'')}</p>
   {currentQuote?.payment?<SandboxPayment key={currentQuote.payment.id} payment={currentQuote.payment}/>:<button className="button" disabled>Payment unavailable</button>}
  </section>
 </div>;
}
