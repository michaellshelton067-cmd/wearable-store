export function setupCustomers({api,node,$}){
 const link=$('customer-link'),section=$('customers'),form=$('customer-form'),list=$('customer-list');
 const status=$('customer-status'),search=$('customer-search'),save=$('customer-save');
 const root='/admin/customers';
 let current=null,dirty=false,page=1,sequence=0,filters={},saving=false;
 link.hidden=false;
 const canLeave=()=>!saving&&(!dirty||confirm('Discard unsaved profile changes?'));
 function showProfile(row){
  current=row;
  form.reset();
  $('customer-title').textContent=row?'Edit profile / Revision '+row.revision:'New manual profile';
  for(const key of ['name','email','phone','note'])form.elements.namedItem(key).value=row?.[key]??'';
  form.elements.namedItem('tags').value=row?.tags.join(', ')??'';
  const history=$('customer-history');
  history.replaceChildren();
  if(row){
   history.append(node('h3','Recent changes'));
   for(const event of row.timeline)history.append(node('div',new Date(event.created_at).toLocaleString()+' / '+event.actor+' / '+event.kind+' / '+event.fields.join(', '),'event'));
  }
  dirty=false;form.hidden=false;save.disabled=false;
  form.elements.namedItem('name').focus({preventScroll:true});
 }
 async function show(path,message=''){
  lastPath=path;
  const request=++sequence;
  dirty=false;current=null;list.hidden=true;form.hidden=true;
  section.hidden=!path.startsWith(root);
  if(section.hidden)return;
  section.scrollIntoView({block:'start'});
  status.textContent='Loading customers...';
  $('customer-add').hidden=path!==root;
  try{
   if(path!==root){
    const id=path.slice(root.length+1);
    const profile=id==='new'?null:await api('customers/'+id);
    if(request!==sequence)return;
    showProfile(profile);
    status.textContent=message||'Enter a name, email or phone.';
    return;
   }
   const data=await api('customers/search',{method:'POST',body:JSON.stringify({...filters,page})});
   if(request!==sequence)return;
   const body=$('customer-rows');
   body.replaceChildren();
   for(const row of data.rows){
    const tr=node('tr'),cell=node('td'),a=node('a',row.name||row.email||row.phone);
    a.href=root+'/'+row.id;
    a.onclick=e=>{if(e.ctrlKey||e.metaKey)return;e.preventDefault();go(a.pathname);};
    cell.append(a);tr.append(cell);
    for(const value of [row.email,row.phone,row.tags.join(', '),new Date(row.created_at).toLocaleDateString()])tr.append(node('td',value||'-'));
    body.append(tr);
   }
   $('customer-prev').disabled=page===1;
   $('customer-next').disabled=page*data.pageSize>=data.count;
   list.hidden=false;
   status.textContent=data.count?data.count+(data.count===1?' profile':' profiles')+' / Page '+page+' of '+Math.ceil(data.count/data.pageSize):'No matching profiles.';
  }catch{
   if(request!==sequence)return;
   status.textContent='Customer data unavailable. ';
   const back=node('button','Return to customer list');
   back.onclick=()=>go(root);status.append(back);
  }
 }
 function go(path){
  if(!canLeave())return;
  history.pushState(null,'',path);show(path);
 }
 link.onclick=e=>{e.preventDefault();go(root);};
 $('customer-add').onclick=()=>go(root+'/new');
 $('customer-cancel').onclick=()=>go(root);
 $('customer-prev').onclick=()=>{page--;show(root);};
 $('customer-next').onclick=()=>{page++;show(root);};
 search.onsubmit=e=>{e.preventDefault();page=1;filters=Object.fromEntries(new FormData(search));show(root);};
 search.onreset=()=>{filters={};page=1;show(root);};
 form.oninput=()=>{dirty=true;};
 form.onsubmit=async e=>{
  e.preventDefault();
  if(saving)return;
  const input=Object.fromEntries(new FormData(form));
  input.tags=input.tags.split(',').map(t=>t.trim()).filter(Boolean);
  if(current)input.revision=current.revision;
  saving=true;save.disabled=true;status.textContent='Saving...';
  for(const control of form.elements)control.disabled=true;
  try{
   const row=await api(current?'customers/'+current.id:'customers',{method:current?'PATCH':'POST',body:JSON.stringify(input)});
   lastPath=root+'/'+row.id;history.replaceState(null,'',lastPath);showProfile(row);
   status.textContent='Profile saved.';
  }catch(error){status.textContent=error.message;}
  finally{saving=false;for(const control of form.elements)control.disabled=false;}
 };
 addEventListener('beforeunload',e=>{if(dirty||saving){e.preventDefault();e.returnValue=true;}});
 let lastPath=location.pathname;
 addEventListener('popstate',()=>{
  if(location.pathname===lastPath)return;
  if(!canLeave()){history.pushState(null,'',lastPath);return;}
  lastPath=location.pathname;show(lastPath);
 });
 if(location.pathname.startsWith(root))show(location.pathname);
}
