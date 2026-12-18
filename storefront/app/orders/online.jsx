'use client';
import {useEffect,useState} from 'react';
import {SandboxPayment} from '../checkout/payment.jsx';

export default function OnlinePayment({number,recovery}){
 const [payment,setPayment]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const [key,setKey]=useState(''),[link,setLink]=useState(''),[active,setActive]=useState(!!recovery?.active);
 useEffect(()=>{
  const prefix='#resume='+number+'.';
  if(location.hash.startsWith(prefix)){
   setKey(location.hash.slice(prefix.length));
   history.replaceState(history.state,'',location.pathname);
  }
 },[number]);
 async function access(action){
  setBusy(true);setError('');
  try{
   const response=await fetch('/api/checkout/recovery?order='+number+'&action='+action,{
    method:'POST',headers:action==='redeem'?{'X-Payment-Access':key}:{}
   });
   if(!response.ok)throw Error();
   const data=await response.json();
   setActive(!!data.token);
   setKey('');
   setLink(data.token?location.origin+'/orders#resume='+number+'.'+data.token:'');
   if(action==='redeem')setPayment(data);
  }catch{setError('Link unavailable. Check the payment status and refresh your orders.');}
  finally{setBusy(false);}
 }
 async function open(){
  setBusy(true);
  try{
   const response=await fetch('/api/checkout/order?order='+number,{method:'POST'});
   if(!response.ok)throw Error();
   setPayment(await response.json());
  }catch{setError('Online test checkout unavailable. Refresh orders before retrying.');}
  finally{setBusy(false);}
 }
 if(payment)return <><p>Order #{number} / USD {(payment.amount/100).toFixed(2)}</p><SandboxPayment payment={payment}/></>;
 return <>
  {recovery&&<p>{recovery.recovery_status==='declined'?'Payment declined.':recovery.expired?'Checkout expired.':'Payment incomplete.'} Check the payment status before retrying.</p>}
  <button type="button" className="button" disabled={busy} onClick={open}>Open sandbox checkout</button>
  {key&&<button type="button" disabled={busy} onClick={()=>access('redeem')}>Resume this payment</button>}
  {recovery&&!key&&<button type="button" disabled={busy} onClick={()=>access('issue')}>Create private retry link</button>}
  {!recovery&&!key&&<button type="button" disabled={busy} onClick={()=>access('create')}>Create private payment link</button>}
  {active&&<button type="button" disabled={busy} onClick={()=>access('cancel')}>Revoke link</button>}
  {link&&<label>Private link for this account only. Expires in 10 minutes.
   <input readOnly value={link} onFocus={event=>event.target.select()}/></label>}
  <p role="alert">{error}</p>
 </>;
}
