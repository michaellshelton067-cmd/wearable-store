const form=document.querySelector('#login-form'),token=document.querySelector('#token'),status=document.querySelector('#status'),button=document.querySelector('#submit');
form.addEventListener('submit',async event=>{
 event.preventDefault();button.disabled=true;status.textContent='Authenticating…';
 try{
  const response=await fetch('/api/admin/session',{method:'POST',headers:{Authorization:'Bearer '+token.value.trim()}});
  if(!response.ok)throw Error();
  token.value='';location.replace('/admin/products');
 }catch{status.textContent='Authentication failed. Check the session token.';token.focus();}
 finally{button.disabled=false;}
});