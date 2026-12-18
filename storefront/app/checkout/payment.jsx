'use client';
import {useEffect,useRef,useState} from 'react';

async function request(id,action,provider=''){
 const params=new URLSearchParams({id,action,provider});
 const response=await fetch('/api/checkout/payment?'+params,{method:'POST',cache:'no-store'});
 if(!response.ok)throw Error('Payment unavailable');
 return response.json();
}

let loading;
function stripeJS(){
 if(window.Stripe)return Promise.resolve(window.Stripe);
 if(!loading)loading=new Promise((resolve,reject)=>{
  const script=document.createElement('script');
  script.src='https://js.stripe.com/endive/stripe.js';
  script.onload=()=>resolve(window.Stripe);
  script.onerror=()=>{loading=null;reject(Error('Stripe unavailable'));};
  document.head.append(script);
 });
 return loading;
}

function StripeForm({id,connection,onStatus}){
 const express=useRef(null),payment=useRef(null),confirm=useRef(null);
 const [ready,setReady]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('');
 useEffect(()=>{
  let closed=false,wallets,form,submitting=false;
  async function initialize(){
   const Stripe=await stripeJS();
   if(closed)return;
   const stripe=Stripe(connection.publicKey);
   const elements=stripe.elements({clientSecret:connection.clientSecret});
   if(connection.express!==false)wallets=elements.create('expressCheckout');
   form=elements.create('payment',{layout:'accordion'});
   confirm.current=async()=>{
    if(submitting||closed)return;
    submitting=true;setBusy(true);setError('');
    try{
     const validation=await elements.submit();
     if(validation.error)throw Error('Incomplete details');
     const result=await stripe.confirmPayment({elements,redirect:'if_required',
      confirmParams:{return_url:location.origin+'/checkout?payment='+id}});
     if(result.error)throw Error('Unable to confirm');
     if(!closed)await onStatus();
    }catch{if(!closed)setError('Confirmation unavailable. Check the test details and refresh payment status before retrying.');}
    finally{submitting=false;if(!closed)setBusy(false);}
   };
   wallets?.on('confirm',confirm.current);
   form.on('ready',()=>setReady(true));
   form.on('loaderror',()=>setError('Stripe test form unavailable.'));
   wallets?.mount(express.current);
   form.mount(payment.current);
  }
  initialize().catch(()=>{if(!closed)setError('Stripe test checkout unavailable.');});
  return ()=>{closed=true;wallets?.destroy();form?.destroy();};
 },[connection,id]);
 return <div>
  <p>Use test details only. Available wallets and installment options depend on device, account and amount.</p>
  <div ref={express}/><div ref={payment}/>
  <button type="button" className="button" disabled={!ready||busy} onClick={()=>confirm.current()}>Confirm test payment</button>
  <p role="alert">{error}</p>
 </div>;
}

export function SandboxPayment({payment,returning}){
 const {id,methods=[]}=payment;
 const [connection,setConnection]=useState(null),[selected,setSelected]=useState('');
 const [busy,setBusy]=useState(false),[message,setMessage]=useState(''),[complete,setComplete]=useState(false);
 const active=useRef(true);
 async function status(action='status'){
  setBusy(true);
  try{
   const result=await request(id,action);
   setComplete(['authorized','canceled','paid','refunding','refunded'].includes(result.state));
   setMessage('Sandbox payment status: '+result.state+'. No fulfillment requested.');
  }catch{setMessage('Status unavailable. Check your session and retry before starting another test.');}
  finally{setBusy(false);}
 }
 useEffect(()=>{
  active.current=true;
  if(returning)status(returning);
  return ()=>{active.current=false;};
 },[id,returning]);
 async function start(provider){
  setBusy(true);setSelected(provider);setMessage('');
  try{
   const result=await request(id,'start',provider);
   if(!active.current)return;
   if(provider==='paypal')location.assign(result.approval);
   else setConnection(result);
  }catch{setMessage('Unable to open sandbox checkout. Retry with the same provider or request new rates.');}
  finally{setBusy(false);}
 }
 return <section>
  <h2>Test payment</h2>
  {!returning&&!connection&&!complete&&methods.map(method=>
   <button className="button" disabled={busy||!!selected&&selected!==method} key={method} type="button" onClick={()=>start(method)}>
    {payment.display?.[method]?.title||(method==='stripe'?'Stripe test checkout':'PayPal sandbox')}
    {payment.display?.[method]?.description&&<small>{payment.display[method].description}</small>}
   </button>)}
  {!complete&&connection&&<StripeForm id={id} connection={connection} onStatus={()=>status()}/>}
  {(selected||returning)&&<button type="button" disabled={busy} onClick={()=>status()}>Refresh payment status</button>}
  <p role="status">{message}</p>
 </section>;
}

export function PaymentReturn(){
 const [result,setResult]=useState(null);
 useEffect(()=>{
  const params=new URLSearchParams(location.search);
  const id=params.get('payment');
  if(!/^[a-f0-9-]{36}$/.test(id))return;
  history.replaceState(history.state,'',location.pathname);
  setResult({id,cancelled:params.has('cancelled'),action:params.has('approved')?'capture':'status'});
 },[]);
 if(!result)return null;
 if(result.cancelled)return <p role="status">PayPal checkout cancelled. Request new rates to try again.</p>;
 return <SandboxPayment payment={result} returning={result.action}/>;
}
