'use client';
import {useState} from 'react';
const icons={bank:'▥',cod:'▣',check:'✓',none:''};

export default function ManualPayment({offer}){
 const [selected,setSelected]=useState(offer.selection),[busy,setBusy]=useState(false),[error,setError]=useState('');
 async function choose(method){
  setBusy(true);setError('');
  try{
   const params=new URLSearchParams({order:offer.number,method,revision:offer.revision});
   const response=await fetch('/api/checkout/manual?'+params,{method:'POST'});
   if(!response.ok)throw Error('Selection unavailable');
   setSelected((await response.json()).selection);
  }catch{setError('Unable to confirm your selection. Refresh your orders before retrying.');}
  finally{setBusy(false);}
 }
 if(!selected&&!offer.options.length)return null;
 return <div>
  <h3>Manual payment / Sandbox</h3>
  <p>Use test details only. Do not send money. A selection leaves the order unpaid.</p>
  {selected?<div role="status"><strong>{selected.title}</strong><p style={{whiteSpace:'pre-wrap'}}>{selected.instructions}</p></div>:
   offer.options.map(option=><div key={option.id}>
    <p>{option.description}</p>
    <button type="button" className="button" disabled={busy} onClick={()=>choose(option.id)}>
     <span aria-hidden="true">{icons[option.icon]}</span> Choose {option.title}
    </button>
   </div>)}
  <p role="alert">{error}</p>
 </div>;
}
