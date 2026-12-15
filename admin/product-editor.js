import {groups,inspect} from './product-rules.mjs';

export function productEditor({api,node,$,refresh}){
  const host=$('product-edit');
  let dirty=false;
  addEventListener('beforeunload',event=>{
    if(dirty){event.preventDefault();event.returnValue=true;}
  });
  function close(force=false){
    if(!force&&dirty&&!confirm('Discard unsaved product changes?'))return false;
    dirty=false;
    host.replaceChildren();
    return true;
  }
  function render(row,duplicate=false){
    if(!close())return;
    const original=row?.fields||{},id=duplicate?null:row?.id;
    const form=node('form'),nav=node('nav'),inspector=node('section');
    const heading=node('h3',id?'Edit product · revision '+row.revision:duplicate?'Duplicate as draft':'New physical product');
    const status=node('p');status.setAttribute('role','status');
    nav.setAttribute('aria-label','Product sections');
    const controls=new Map();
    function button(title,action){
      const b=node('button',title);b.type='button';b.onclick=action;return b;
    }
    for(const [name,entries] of Object.entries(groups)){
      const group=node('fieldset');
      group.append(node('legend',name));
      group.hidden=name!=='General';
      const select=()=>{
        for(const section of form.querySelectorAll('fieldset'))section.hidden=section!==group;
        for(const tab of nav.children)tab.setAttribute('aria-pressed',String(tab===current));
      };
      const current=button(name,select);
      current.setAttribute('aria-pressed',String(!group.hidden));nav.append(current);
      for(const [key,label] of Object.entries(entries)){
        const wrap=node('label',label);
        const input=node(key==='intent'?'select':name==='Content'||key==='attributes'?'textarea':'input');
        if(key==='intent')for(const option of ['','transactional','commercial','informational'])
          input.add(new Option(option,option));
        if(['width','height','length','weight'].includes(key)){input.type='number';input.min='1';}
        input.name=key;
        input.value=duplicate&&key==='slug'?'':original[key]??'';
        if(duplicate&&key==='name')input.value=(input.value||row.legacy_key)+' copy';
        wrap.append(input);group.append(wrap);
        controls.set(key,{input,select});
      }
      form.append(group);
    }
    function values(){
      return Object.fromEntries([...controls].filter(([,c])=>c.input.value.trim()).map(([key,{input}])=>
        [key,input.type==='number'?Number(input.value):input.value.trim()]));
    }
    const reason=node('input'),label=node('label','Reason for change');
    reason.required=true;label.append(reason);
    const save=node('button','Save draft');
    form.append(label,save);
    function preview(){
      const data=values(),report=inspect(data);
      inspector.replaceChildren(node('h4','Search preview'),node('strong',report.title||'Title missing'),
        node('p',report.description||'Description missing'));
      for(const issue of report.issues){
        const field=controls.get(issue.field);
        inspector.append(button(issue.severity+' · '+issue.reason+' — '+issue.remedy,()=>{
          field.select();field.input.focus();
        }));
      }
    }
    let operation=crypto.randomUUID();
    form.oninput=()=>{operation=crypto.randomUUID();dirty=true;preview();};
    async function submit(archive){
      if(!reason.reportValidity())return;
      const patch=values();
      if(id)for(const key of Object.keys(patch))if(patch[key]===original[key])delete patch[key];
      const change={operation,revision:id?row.revision:0,reason:reason.value,
        ...(archive?{action:'archive'}:{patch}),...(duplicate?{source:row.id,sourceRevision:row.revision}:{})};
      save.disabled=true;
      try{
        await api(id?'products/'+id:'products',{method:id?'PATCH':'POST',body:JSON.stringify(change)});
        close(true);await refresh();
      }catch(error){status.textContent=error.message;save.disabled=false;}
    }
    form.onsubmit=event=>{event.preventDefault();submit(false);};
    const main=node('div');
    if(id)main.append(button('Archive',()=>{if(confirm('Archive this proposal?'))submit(true);}));
    main.append(button('Close',()=>close()),status,form);
    const layout=node('div',undefined,'product-layout');layout.append(main,inspector);
    host.append(heading,nav,layout);
    preview();host.scrollIntoView();
  }
  $('product-staff').addEventListener('input',()=>close(true));
  return render;
}
