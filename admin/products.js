import {presetPanel} from '/product-presets.js';
import {seoDashboard} from '/seo-dashboard.js';
import {productEditor} from '/product-editor.js';
export function setupProducts({api,$,node,go,readOnly}) {
  const panel=$('products'),form=$('product-query'),body=$('product-rows');
  const previous=$('product-previous'),next=$('product-next'),summary=$('product-summary');
  let generation=0;
  const selected=new Map();
  const batch=node('details'),csv=node('textarea'),mapping=node('input'),field=node('select'),value=node('input');
  const reason=node('input'),file=node('input'),report=node('pre'),apply=node('button','Apply preview');
  batch.hidden=readOnly;
  batch.append(node('summary','Bulk edit, CSV import and export'));
  batch.id='batch-tools';
  const importButton=$('product-import');
  importButton.hidden=readOnly;
  importButton.setAttribute('aria-controls',batch.id);
  importButton.setAttribute('aria-expanded','false');
  batch.ontoggle=()=>importButton.setAttribute('aria-expanded',String(batch.open));
  importButton.onclick=()=>{
    batch.open=!batch.open;
    if(batch.open)batch.querySelector('summary').focus();
  };
  file.type='file';file.accept='.csv';
  for(const key of ['title','meta','topic','summary','category','brand','collections','description','vendor','socialTitle'])
    field.add(new Option(key,key));
  for(const [name,input] of [['CSV file',file],['CSV rows including id and revision',csv],['Map columns (source=target,...)',mapping],
    ['Selected field',field],['New value',value],['Batch reason',reason]]){
    const label=node('label',name);label.append(input);batch.append(label);
  }
  let preview=null;
  function reset(){apply.disabled=true;preview=null;report.textContent='';}
  file.onchange=async()=>{reset();if(file.files[0])csv.value=await file.files[0].text();};
  batch.oninput=reset;
  async function run(action){
    const rows=Array.from(selected,([id,revision])=>({id,revision,patch:{[field.value]:value.value}}));
    const input=action==='apply'?preview:{operation:crypto.randomUUID(),reason:reason.value,
      ...(csv.value&&action!=='export'?{csv:csv.value,mapping:Object.fromEntries(mapping.value.split(',').filter(Boolean).map(s=>s.split('=')))}:{rows})};
    if(!input)return;
    try{
      const result=await api('products/batch',{method:'POST',body:JSON.stringify({...input,action})});
      if(result.csv){
        const a=node('a');a.href=URL.createObjectURL(new Blob([result.csv],{type:'text/csv'}));a.download='product-export.csv';a.click();
        URL.revokeObjectURL(a.href);return;
      }
      reset();
      if(result.diff?.length){preview=input;apply.disabled=false;}
      if(result.applied){selected.clear();await show();}
      report.textContent=JSON.stringify(result,null,2);
    }catch(error){report.textContent=error.message;}
  }
  for(const action of ['preview','export']){
    const control=node('button',action==='preview'?'Preview changes':'Export selected');
    control.onclick=()=>run(action);batch.append(control);
  }
  apply.onclick=()=>run('apply');reset();batch.append(apply,report);
  const editor=productEditor({api,node,$,readOnly,refresh:()=>go(history.state?.returnTo||'/admin/products')});
  const edit=(row,duplicate=false)=>go('/admin/products/'+row.id+(duplicate?'/duplicate':'/edit'));
  const dashboard=seoDashboard({api,node,$,edit,selection:selected});
  async function showEditor(){
    const request=++generation;
    const host=$('product-edit'),staff=$('product-staff');
    if(location.pathname==='/admin/products/new'){
      editor.render();
      return true;
    }
    const id=location.pathname.split('/')[3];
    const retry=node('button','Load product');
    retry.onclick=showEditor;
    const status=node('p','Enter your product staff credential to load this product.');
    status.setAttribute('role','status');
    host.replaceChildren(status,retry);
    if(!staff.value)return false;
    retry.disabled=true;staff.readOnly=true;
    status.textContent='Loading product…';
    try{
      const detail=await api('products/'+id);
      if(request!==generation)return false;
      editor.render(detail,location.pathname.endsWith('/duplicate'));
      if(readOnly)for(const field of $('product-editor').querySelectorAll('#product-edit input,#product-edit select,#product-edit textarea,#product-edit button:not(nav button),#editor-extra :is(input,select,textarea,button)')){
        if(field.textContent!=='Close')field.disabled=true;
      }
      return true;
    }catch(error){
      if(request!==generation)return false;
      status.textContent=error.message;
      retry.disabled=staff.readOnly=false;
      return false;
    }
  }
  const columns=Array.from(panel.querySelectorAll('thead th')).slice(1).map((header,i)=>{
    const toggle=node('input');toggle.type='checkbox';toggle.checked=true;
    toggle.onchange=applyColumns;
    const label=node('label',header.textContent);label.append(toggle);return {toggle,label,index:i+1,heading:header.textContent};
  });
  function applyColumns(){
    for(const {toggle,index} of columns)for(const row of body.closest('table').rows)
      if(row.cells[index])row.cells[index].hidden=!toggle.checked;
  }
  const view=presetPanel({api,node,kind:'view',read:()=>({query:new URLSearchParams(new FormData(form)).toString(),
    hidden:columns.filter(c=>!c.toggle.checked).map(c=>c.index)}),apply:settings=>{
    for(const c of columns)c.toggle.checked=!settings.hidden.includes(c.index);
    go('/admin/products?'+settings.query);
  }});
  view.append(...columns.map(c=>c.label));$('catalog-tools').append(view,batch);
  $('product-new').hidden=readOnly;
  $('product-new').onclick=()=>go('/admin/products/new');
  const money=n=>n===null?'Unknown':'$'+(n/100).toFixed(2);
  const covers=new IntersectionObserver(entries=>{
    for(const {target,isIntersecting} of entries){
      if(!isIntersecting)continue;
      covers.unobserve(target);
      if(!target.isConnected)continue;
      api('products/'+target.dataset.id+'/cover').then(async({thumbnail})=>{
        const image=await createImageBitmap(new Blob([Uint8Array.from(atob(thumbnail),c=>c.charCodeAt(0))],{type:'image/webp'}));
        target.getContext('2d').drawImage(image,0,0,36,36);image.close();
        target.hidden=false;
        target.nextElementSibling?.matches('svg')&&target.nextElementSibling.remove();
      }).catch(()=>target.remove());
    }
  });
  async function show() {
    covers.disconnect();
    const request=++generation;
    const params=new URLSearchParams(location.search);
    for(const field of form.elements)if(field.name)field.value=params.get(field.name)||'';
    body.replaceChildren();
    previous.disabled=next.disabled=true;
    if([...$('product-filters').querySelectorAll('[name]')].some(field=>field.value))$('product-filters').open=true;
    if(!$('product-staff').value){
      summary.textContent='Enter your staff credential to search the catalog.';
      return;
    }
    summary.textContent='Loading products…';
    try {
      const result=await api('products?'+params);
      if(request!==generation)return;
      for(const row of result.rows){
        const tr=node('tr'),title=node('td'),entry=node('div',undefined,'product-entry');
        const icon=document.createElementNS('http://www.w3.org/2000/svg','svg');
        icon.setAttribute('aria-hidden','true');
        icon.setAttribute('width','36');icon.setAttribute('height','36');
        const ring=document.createElementNS(icon.namespaceURI,'circle');
        for(const [key,value] of Object.entries({cx:18,cy:18,r:12,stroke:row.swatch||'currentColor','stroke-width':5,fill:'none'}))ring.setAttribute(key,value);
        icon.append(ring);
        if(row.swatch)entry.append(icon);
        if(row.has_cover&&row.status!=='archived'){
          const cover=node('canvas');cover.setAttribute('aria-hidden','true');
          cover.width=cover.height=36;cover.dataset.id=row.id;
          entry.prepend(cover);covers.observe(cover);
        }
        const mark=node('input');mark.type='checkbox';mark.checked=selected.has(row.id);
        mark.setAttribute('aria-label','Select '+row.id);
        mark.onchange=()=>{reset();if(mark.checked)selected.set(row.id,row.revision);else selected.delete(row.id);};
        const identity=node('div');
        identity.append(node('strong',row.name),node('small',row.id));
        entry.prepend(mark);
        entry.append(identity);
        title.append(entry);
        for(const action of readOnly?['View']:['Edit','Duplicate']){
          const control=node('button',action);
          control.onclick=()=>edit(row,action==='Duplicate');
          identity.append(control);
        }
        tr.append(title);
        const values=[row.status+' · r'+row.revision,row.variants,
          money(row.low)+(row.low===row.high?'':' – '+money(row.high)),
          row.stock,row.issues.join(', ')||'No missing fields'];
        for(const {heading,index} of columns){
          const cell=node('td',values[index-1]);
          const caption=node('span',heading,'mobile-column');
          caption.setAttribute('aria-hidden','true');
          cell.prepend(caption);
          tr.append(cell);
        }
        body.append(tr);
      }
      applyColumns();
      summary.textContent=result.total+' matches · page '+result.page;
      previous.disabled=result.page<=1;
      next.disabled=result.page*result.limit>=result.total;
      previous.onclick=()=>navigate(result.page-1);
      next.onclick=()=>navigate(result.page+1);
    } catch(error){if(request===generation)summary.textContent=error.message;}
  }
  function navigate(page) {
    const params=new URLSearchParams(new FormData(form));
    params.set('page',page);
    for(const [name,value] of [...params])if(!value)params.delete(name);
    go('/admin/products?'+params);
  }
  form.onsubmit=e=>{e.preventDefault();navigate(1);};
  $('product-staff').addEventListener('input',()=>{generation++;covers.disconnect();reset();selected.clear();csv.value='';body.replaceChildren();summary.textContent='';});
  return {
    show,showEditor,
    showSeo:()=>{if($('product-staff').value)return dashboard();},
    leave(){
      if(!editor.close())return false;
      $('product-staff').readOnly=false;
      generation++;
      covers.disconnect();
      return true;
    }
  };
}
