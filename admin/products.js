import {productEditor} from '/product-editor.js';
export function setupProducts({api,$,node}) {
  const panel=$('products'),form=$('product-query'),body=$('product-rows');
  const previous=$('product-previous'),next=$('product-next'),summary=$('product-summary');
  let generation=0;
  const edit=productEditor({api,node,$,refresh:show});
  $('product-new').onclick=()=>edit();
  const money=n=>n===null?'Unknown':'$'+(n/100).toFixed(2);
  async function show() {
    const request=++generation;
    panel.hidden=location.pathname!=='/admin/products';
    if(panel.hidden)return;
    const params=new URLSearchParams(location.search);
    for(const field of form.elements)if(field.name)field.value=params.get(field.name)||'';
    body.replaceChildren();
    previous.disabled=next.disabled=true;
    panel.querySelector('h2').focus();
    if(!$('product-staff').value){
      summary.textContent='Enter your product staff credential above and select Search products.';
      return;
    }
    summary.textContent='Loading products…';
    try {
      const result=await api('products?'+params);
      if(request!==generation)return;
      for(const row of result.rows){
        const tr=node('tr'),title=node('td');
        const icon=document.createElementNS('http://www.w3.org/2000/svg','svg');
        icon.setAttribute('aria-hidden','true');
        icon.setAttribute('width','36');icon.setAttribute('height','36');
        const ring=document.createElementNS(icon.namespaceURI,'circle');
        for(const [key,value] of Object.entries({cx:18,cy:18,r:12,stroke:row.swatch||'currentColor','stroke-width':5,fill:'none'}))ring.setAttribute(key,value);
        icon.append(ring);
        if(row.swatch)title.append(icon);
        title.append(node('strong',row.name),node('br'),node('small',row.id));
        for(const action of ['Edit','Duplicate']){
          const control=node('button',action);
          control.onclick=async()=>{
            try{
              const detail=await api('products/'+row.id);
              if(request===generation)edit(detail,action==='Duplicate');
            }catch(error){summary.textContent=error.message;}
          };
          title.append(control);
        }
        tr.append(title,node('td',row.status+' · r'+row.revision),node('td',row.variants),
          node('td',money(row.low)+(row.low===row.high?'':' – '+money(row.high))),
          node('td',row.stock),node('td',row.issues.join(', ')||'No missing fields'));
        body.append(tr);
      }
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
    history.pushState({},'', '/admin/products?'+params);
    show();
  }
  form.onsubmit=e=>{e.preventDefault();navigate(1);};
  $('products-link').onclick=e=>{e.preventDefault();history.pushState({},'','/admin/products');show();};
  $('product-staff').addEventListener('input',()=>{generation++;body.replaceChildren();summary.textContent='';});
  addEventListener('popstate',show);
  show();
}
