'use client';
import {useState} from 'react';
export default function LoginForm(){
 const [busy,setBusy]=useState(false),[message,setMessage]=useState('');
 async function submit(event){event.preventDefault();if(busy)return;const form=event.currentTarget;const data=new FormData(form);setBusy(true);setMessage('');try{const response=await fetch('/api/account/login',{method:'POST',headers:{'Content-Type':'application/json'},credentials:'same-origin',body:JSON.stringify({email:data.get('email'),password:data.get('password')}),signal:AbortSignal.timeout(15000)});if(response.ok){form.reset();setMessage('Signed in.');}else setMessage(response.status===429?'Too many attempts. Try again later.':'Unable to sign in.');}catch{setMessage('Sign-in service unavailable.');}finally{setBusy(false);}}
 return <form onSubmit={submit}><label>Email<input name="email" type="email" autoComplete="username" required maxLength={254}/></label><label>Password<input name="password" type="password" autoComplete="current-password" required maxLength={1024}/></label><button type="submit" disabled={busy}>{busy?'Signing in…':'Sign in'}</button><p role="status">{message}</p></form>;
}
