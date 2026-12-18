'use client';
import {priceLabel} from '../lib/catalog.mjs';
import {useState} from 'react';
export default function VariantPicker({product,prices}){const [size,setSize]=useState(''),[status,setStatus]=useState('');function add(){if(!size)return;try{const stored=JSON.parse(localStorage.getItem('ring-edit-draft-v1')||'[]');if(!Array.isArray(stored))throw Error('Invalid draft');const item=stored.find(x=>x.id===product.id&&x.size===Number(size));if(item){if(item.qty>=9){setStatus('Draft quantity limit reached.');return;}item.qty++;}else stored.push({id:product.id,size:Number(size),qty:1});localStorage.setItem('ring-edit-draft-v1',JSON.stringify(stored));setStatus('Added to draft cart. No order placed.');}catch{setStatus('Unable to save the draft locally.');}}
const selected = prices[size];
return <div className="picker">
 <p aria-live="polite" aria-atomic="true">
  <strong>{priceLabel(selected ?? product.price*100)}</strong>
  {selected ? ' Draft price for size '+size : ' Reference price'}
 </p>
 <p className="muted">Inventory is not verified.</p>
 <h3>Select a reference size</h3><div className="sizes">{product.sizes.map(s=><button type="button" key={s} aria-label={prices[s] ? "Size "+s+", draft price "+priceLabel(prices[s]) : "Size "+s+", reference price "+priceLabel(product.price*100)} aria-pressed={Number(size)===s} onClick={()=>{setSize(String(s));setStatus('')}}>{s}</button>)}</div><button className="button" disabled={!size} onClick={add}>Add to draft cart</button><p role="status">{status}</p><p className="muted">Checkout is disabled. Sizing is a draft catalog reference.</p></div>}
