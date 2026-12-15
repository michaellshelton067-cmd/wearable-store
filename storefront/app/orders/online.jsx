'use client';
import {useState} from 'react';
import {SandboxPayment} from '../checkout/payment.jsx';

export default function OnlinePayment({number}){
 const [payment,setPayment]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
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
 return <><button type="button" className="button" disabled={busy} onClick={open}>Open sandbox checkout</button><p role="alert">{error}</p></>;
}
