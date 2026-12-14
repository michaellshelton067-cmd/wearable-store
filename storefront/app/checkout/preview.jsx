'use client';
import {useEffect,useState} from 'react';
import {quote,priceLabel} from '../../lib/catalog.mjs';
const storageKey='ring-edit-draft-v1';
export default function CheckoutPreview(){
 const [postal,setPostal]=useState(''),[state,setState]=useState(''),[cart,setCart]=useState([]),[status,setStatus]=useState('');
 useEffect(()=>{try{const items=JSON.parse(localStorage.getItem(storageKey)||'[]');if(!Array.isArray(items))throw Error('Invalid cart');if(items.length)quote(items);setCart(items);}catch{setStatus('Unable to load draft cart.');}},[]);
 function change(index,qty){try{const next=cart.map((line,i)=>i===index?{...line,qty}:line).filter(line=>line.qty>0);if(next.length)quote(next);localStorage.setItem(storageKey,JSON.stringify(next));setCart(next);setStatus('Draft cart updated.');}catch{setStatus('Unable to update draft cart.');}}
 let summary=null;try{if(cart.length)summary=quote(cart);}catch{}
 const valid=/^\d{5}(-\d{4})?$/.test(postal)&&/^[A-Z]{2}$/.test(state);
 return <div style={{display:'grid',gap:'1.5rem',maxWidth:640}}><section><h2>Your draft cart</h2>{cart.length?cart.map((line,i)=><article key={line.id+':'+line.size+':'+i}><p>{line.id} · Size {line.size} · Quantity {line.qty}</p><button type="button" disabled={line.qty>=9} onClick={()=>change(i,line.qty+1)}>Increase</button> <button type="button" disabled={line.qty<=1} onClick={()=>change(i,line.qty-1)}>Decrease</button> <button type="button" onClick={()=>change(i,0)}>Remove</button></article>):<p>Your draft cart is empty.</p>}<p role="status">{status}</p></section><section><h2>Delivery destination</h2><p>United States · USD</p><label>State code <input value={state} maxLength={2} onChange={e=>setState(e.target.value.toUpperCase())} autoComplete="address-level1"/></label><p><label>ZIP code <input value={postal} onChange={e=>setPostal(e.target.value)} autoComplete="postal-code" inputMode="numeric" maxLength={10}/></label></p><p role="status">{valid?'Destination format accepted. Shipping service not connected.':'Enter a two-letter state code and ZIP code.'}</p></section><section><h2>Order summary</h2><dl><dt>Reference subtotal</dt><dd>{summary?priceLabel(summary.reference_subtotal_cents):'—'}</dd><dt>Shipping</dt><dd>Not quoted</dd><dt>Tax</dt><dd>Not quoted</dd><dt>Total</dt><dd>Unavailable</dd></dl><button className="button" disabled>Payment unavailable</button></section></div>;
}
