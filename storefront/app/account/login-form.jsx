'use client';
import {useState} from 'react';

export default function LoginForm({signedIn}){
 const [register,setRegister]=useState(false);
 const [busy,setBusy]=useState(false);
 const [message,setMessage]=useState('');
 const action=signedIn?'logout':register?'register':'login';
 const label=signedIn?'Sign out':register?'Create account':'Sign in';
 async function submit(event){
  event.preventDefault();
  if(busy)return;
  const form=event.currentTarget;
  const data=new FormData(form);
  setBusy(true);
  setMessage('');
  try{
   const response=await fetch('/api/account/'+action,{
    method:'POST',headers:{'Content-Type':'application/json'},credentials:'same-origin',
    body:JSON.stringify(signedIn?{}:{email:data.get('email'),password:data.get('password')}),
    signal:AbortSignal.timeout(45000)
   });
   if(response.ok){
    form.reset();
    window.location.replace('/account');
    return;
   }
   if(response.status===429)setMessage('Too many attempts. Try again in 15 minutes.');
   else if(register&&response.status===400)setMessage('Use at least 12 characters and at most 72 bytes.');
   else setMessage(signedIn?'Sign-out failed. Please retry.':register?'Unable to create account. Try signing in.':'Unable to sign in.');
  }catch{setMessage('Account service unavailable. Please retry.');}
  finally{setBusy(false);}
 }
 return <form onSubmit={submit} className="account-form">
  {signedIn?<p>You are signed in.</p>:<>
   <label>Email<input name="email" type="email" autoComplete="username" required maxLength={254}/></label>
   <label>Password<input key={action} name="password" type="password" autoComplete={register?'new-password':'current-password'}
    required minLength={register?12:1} maxLength={register?72:1024}/></label>
   {register&&<p>Use at least 12 characters and at most 72 bytes.</p>}
  </>}
  <button className="button" type="submit" disabled={busy}>{busy?'Please wait…':label}</button>
  {!signedIn&&<button className="link" type="button" disabled={busy} onClick={()=>{setRegister(!register);setMessage('');}}>
   {register?'Sign in instead':'Create an account'}
  </button>}
  <p role="status">{message}</p>
 </form>;
}
