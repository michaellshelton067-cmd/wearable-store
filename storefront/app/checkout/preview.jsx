'use client';
import {useState} from 'react';
export default function CheckoutPreview(){
 const [postal,setPostal]=useState(''),[state,setState]=useState('');
 const valid=/^\d{5}(-\d{4})?$/.test(postal)&&/^[A-Z]{2}$/.test(state);
 return <div style={{display:'grid',gap:'1.5rem',maxWidth:640}}><section><h2>Delivery destination</h2><p>United States · USD</p><label>State code <input value={state} maxLength={2} onChange={e=>setState(e.target.value.toUpperCase())} autoComplete="address-level1"/></label><p><label>ZIP code <input value={postal} onChange={e=>setPostal(e.target.value)} autoComplete="postal-code" inputMode="numeric" maxLength={10}/></label></p><p role="status">{valid?'Destination format accepted. Shipping service not connected.':'Enter a two-letter state code and ZIP code.'}</p></section><section><h2>Order summary</h2><dl><dt>Products</dt><dd>Cart integration pending</dd><dt>Shipping</dt><dd>Not quoted</dd><dt>Tax</dt><dd>Not quoted</dd><dt>Total</dt><dd>Unavailable</dd></dl><button className="button" disabled>Payment unavailable</button></section></div>;
}
