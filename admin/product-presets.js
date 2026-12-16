export function presetPanel({api,node,kind,read,apply}){
  const wrap=node('details'),name=node('input'),available=node('select'),status=node('p');
  const reload=node('button','Load saved '+kind+'s'),save=node('button','Save new version'),use=node('button','Apply '+kind);
  const label=node('label',kind+' name'),options=node('label','Saved versions');
  let items=[];
  for(const b of [reload,save,use])b.type='button';
  label.append(name);options.append(available);
  status.setAttribute('role','status');
  wrap.append(node('summary',kind==='view'?'Saved views and columns':'Product templates'),label,save,reload,options,use,status);
  async function load(){
    items=(await api('products/presets')).filter(item=>item.kind===kind);
    available.replaceChildren(...items.map((item,i)=>new Option(item.name+' / v'+item.version,String(i))));
    status.textContent=items.length+' saved versions';
  }
  reload.onclick=()=>load().catch(error=>status.textContent=error.message);
  save.onclick=async()=>{
    try{
      const value=name.value.trim(),version=items.find(i=>i.name===value)?.version||0;
      await api('products/presets',{method:'POST',body:JSON.stringify({kind,name:value,version,settings:read()})});
      await load();
    }catch(error){status.textContent=error.message;}
  };
  use.onclick=()=>{
    const item=items[available.value];
    if(item){name.value=item.name;apply(item.settings);}
  };
  return wrap;
}
