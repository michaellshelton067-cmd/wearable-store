export function seoDashboard({api,node,$,edit,selection}){
  const section=$('discovery-results'),query=node('input'),severity=node('select'),owner=node('input');
  const output=node('div'),health=node('p'),refresh=node('button','Refresh checks');
  let data;
  health.textContent='Enter your staff credential and select Refresh checks.';
  for(const option of ['all','blocker','warning','unchecked','archived'])severity.add(new Option(option,option));
  for(const [name,field] of [['Topic, category, path or product',query],['Severity or state',severity],['Owner',owner]]){
    const label=node('label',name);label.append(field);$('discovery-filters').append(label);field.oninput=draw;
  }
  health.setAttribute('role','status');section.append(health,output);$('discovery-actions').append(refresh);
  async function open(row,field){
    try{
      if(!await edit(row))return;
      const control=Array.from($('product-edit').querySelectorAll('[name]')).find(c=>c.name===field);
      const tab=control?.closest('fieldset')?.querySelector('legend')?.textContent||
        ({gallery:'Media',prices:'Pricing',variants:'Variants',inventory:'Inventory',related:'Internal links'})[field]||'Product feeds';
      Array.from($('product-edit').querySelectorAll('nav button')).find(b=>b.textContent===tab)?.click();
      control?.focus();
    }catch(error){health.textContent=error.message;}
  }
  function draw(){
    output.replaceChildren();if(!data)return;
    let count=0;
    for(const row of data.rows){
      if(!JSON.stringify([row.name,row.id,row.topic,row.secondary,row.category,row.routes]).toLowerCase().includes(query.value.toLowerCase()))continue;
      const issues=row.issues.filter(i=>(!owner.value||i.owner===owner.value)&&
        (!['warning','blocker'].includes(severity.value)||i.severity===severity.value));
      if((owner.value||['warning','blocker'].includes(severity.value))&&!issues.length||
        severity.value==='unchecked'&&row.checked_at||severity.value==='archived'&&row.status!=='archived')continue;
      count++;
      const card=node('article'),check=node('input'),label=node('label','Select for bulk metadata');
      check.type='checkbox';check.checked=selection.has(row.id);
      check.onchange=()=>{if(check.checked)selection.set(row.id,row.revision);else selection.delete(row.id);};
      label.append(check);
      const inspect=node('button','Inspect saved revision');inspect.onclick=()=>open(row);
      card.append(node('h3',row.name+' / r'+row.revision),label,inspect,
        node('p',[row.category,row.topic,row.secondary].filter(Boolean).join(' / ')||'No topics assigned'),
        node('p','Checked '+(row.checked_at||'not yet')+' / intended '+(row.indexing||'noindex')+' / observed unknown'));
      for(const issue of issues){
        const fix=node('button',issue.locale+' / '+issue.severity+' / '+issue.owner+' / '+issue.reason+' / '+issue.remedy);
        fix.onclick=()=>open(row,issue.field);card.append(fix);
      }
      const details=node('details');
      details.append(node('summary','Routes, canonical targets and evidence'),node('pre',JSON.stringify({
        technical:row.inspection,inspected:row.inspected_at,routes:row.routes,pages:row.pages,canonical:row.canonical,issues,acknowledgements:row.acknowledgements},null,2)));
      card.append(details);output.append(card);
    }
    health.textContent=count+' products / '+data.categories.length+' categories / '+data.sitemap.length+' private sitemap shards';
    const map=node('details'),stats=data.health;
    map.append(node('summary','Keyword mapping / '+data.topics.length+' topics'));
    for(const {topic,ids} of data.topics){
      const group=node('section');
      group.append(node('h4',topic+(ids.length>1?' / possible overlap':'')));
      for(const id of ids){
        const row=data.rows.find(item=>item.id===id);
        const action=node('button',row.name+' / '+id);
        action.onclick=()=>open(row,'topic');group.append(action);
      }
      map.append(group);
    }
    health.textContent+=' / '+stats.blockers+' blockers / '+stats.warnings+' warnings / '+stats.unchecked+
      ' unchecked / '+stats.redirects+' historical routes / '+stats.withdrawn+' archived routes';
    output.prepend(map);
    const failures=node('details');
    failures.append(node('summary','Private preview 404 and 410 responses'));
    for(const item of data.failures){
      const line=node('p',item.status+' / '+(item.path||'Unregistered paths and facets')+
        ' / '+item.hits+' requests / last seen '+item.last_seen);
      const row=data.rows.find(r=>r.id===item.id);
      if(row){
        const action=node('button','Review handle');action.onclick=()=>open(row,'slug');line.append(action);
      }
      failures.append(line);
    }
    if(!data.failures.length)failures.append(node('p','No recorded failures in this view.'));
    output.prepend(failures);
    const details=node('details');
    details.append(node('summary','Categories, sitemap and robots'),node('pre',JSON.stringify({
      categories:data.categories,sitemap:data.sitemap,robots:data.robots},null,2)));
    output.prepend(details);
  }
  let generation=0;
  async function load(){
    const key=++generation;
    try{
      const result=await api('products/seo');
      if(key!==generation)return;
      data=result;draw();
    }catch(error){health.textContent=error.message;}
  }
  refresh.onclick=load;
  $('product-staff').addEventListener('input',()=>{generation++;data=null;output.replaceChildren();health.textContent='';});
  return load;
}
