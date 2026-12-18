import {presetPanel} from '/product-presets.js';
import {resolveMetadata,searchPreview} from '/product-metadata.mjs';
import {groups,inspect,localizedFields,choices} from './product-rules.mjs';

export function productEditor({api,node,$,refresh,readOnly}){
  const host=$('product-edit');
  let dirty=false;
  addEventListener('beforeunload',event=>{
    if(dirty){event.preventDefault();event.returnValue=true;}
  });
  function close(force=false){
    if(!force&&dirty&&!confirm('Discard unsaved product changes?'))return false;
    dirty=false;
    host.replaceChildren();
    $('editor-actions').replaceChildren();
    $('editor-extra').replaceChildren();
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
      const group=node('fieldset',undefined,'field-grid');
      group.append(node('legend',name));
      group.hidden=name!=='General';
      const select=()=>{
        for(const section of form.querySelectorAll(':scope > fieldset'))section.hidden=section!==group;
        for(const tab of nav.children)tab.setAttribute('aria-pressed',String(tab===current));
      };
      const current=button(name,select);
      current.setAttribute('aria-pressed',String(!group.hidden));nav.append(current);
      for(const [key,label] of Object.entries(entries)){
        const wrap=node('label',label);
        const input=node(choices[key]?'select':name==='Content'||key==='attributes'?'textarea':'input');
        if(choices[key])for(const option of ['',...choices[key]])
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
    const matrix=node('fieldset'),records=[];
    matrix.hidden=true;
    matrix.append(node('legend','Variants'),node('p','One option per line, for example Size=100g. Use the same option names throughout.'));
    const matrixTab=button('Variants',()=>{
      for(const group of form.querySelectorAll(':scope > fieldset'))group.hidden=group!==matrix;
      for(const tab of nav.children)tab.setAttribute('aria-pressed',String(tab===matrixTab));
    });
    nav.append(matrixTab);form.append(matrix);
    function addVariant(v={}){
      const wrap=node('div'),fields={};
      wrap.append(node('strong',v.id||'New variant'));
      for(const [key,text] of Object.entries({options:'Options',sku:'SKU',gtin:'GTIN',mpn:'MPN',width:'Width mm',height:'Height mm',length:'Length mm',weight:'Weight g',media:'Schematic override',retired:'Retire'})){
        if(!v.id&&key==='retired')continue;
        const label=node('label',text);
        const field=node(key==='options'?'textarea':key==='media'?'select':'input');
        if(key==='options')field.value=Object.entries(v.options||{}).map(pair=>pair.join('=')).join('\n');
        else if(key==='retired'){field.type='checkbox';field.checked=!!v.retired;}
        else{
          if(key==='media')for(const view of ['','angled','overhead','detail'])field.add(new Option(view,view));
          field.value=v[key]||'';
        }
        fields[key]=field;
        label.append(field);wrap.append(label);
      }
      if(!v.id)wrap.append(button('Remove row',()=>{wrap.remove();records.splice(records.indexOf(read),1);form.oninput();}));
      function read(){
        const data=v.id?{id:v.id}:{};
        const pairs=fields.options.value.split('\n').map(line=>line.split('=').map(x=>x.trim()));
        data.options=Object.fromEntries(pairs);
        if(pairs.some(pair=>pair.length!==2)||Object.keys(data.options).length!==pairs.length)data.options={};
        for(const key of ['sku','gtin','mpn','media'])if(fields[key].value)data[key]=fields[key].value.trim();
        for(const key of ['width','height','length','weight'])if(fields[key].value)data[key]=Number(fields[key].value);
        if(fields.retired?.checked)data.retired=true;
        return data;
      }
      records.push(read);matrix.append(wrap);
    }
    matrix.append(button('Add variant',()=>{addVariant();form.oninput();}));
    if(id)for(const variant of original.variants||[])addVariant(variant);
    const pricing=node('fieldset'),offers=[];
    pricing.hidden=true;
    pricing.append(node('legend','Pricing ? integer minor units'));
    const priceTab=button('Pricing',()=>{
      for(const group of form.querySelectorAll(':scope > fieldset'))group.hidden=group!==pricing;
      for(const tab of nav.children)tab.setAttribute('aria-pressed',String(tab===priceTab));
    });
    nav.append(priceTab);form.append(pricing);
    if(!id||!row.pricing)pricing.append(node('p',!id?'Save native variants first.':'Native prices unavailable or pricing grant required.'));
    else {
      const {prices,regions,lists}=row.pricing;
      for(const variant of original.variants||[]){
        const native=prices.filter(p=>p.id===variant.id);
        const group=node('fieldset');group.append(node('legend',variant.sku));
        const conflict=row.pricing.discrepancies.find(d=>d.id===variant.id);
        if(conflict)group.append(node('p','Blocked ? verify native price against private quote of '+conflict.amount+' USD cents.'));
        for(const p of native)group.append(node('p',[p.currency,p.amount??'Unverified',p.region,p.list,p.restricted?'Restricted':''].filter(x=>x!=null).join(' ')));
        const proposals=original.prices?.filter(p=>p.id===variant.id)||[];
        for(const prior of proposals.length?proposals:[{}]){
          const controls={};
          for(const key of ['currency','region','list','amount','compare','cost','free']){
            const label=node('label',key==='free'?'Explicitly allow a free product':key);
            const choices=key==='currency'?[...new Set(regions.map(r=>r.currency_code.toUpperCase()))]:
              key==='region'?regions:key==='list'?lists:null;
            const input=node(choices?'select':'input');
            if(choices){
              if(key!=='currency')input.add(new Option('Base',''));
              for(const option of choices)input.add(new Option(option.name||option.title||option,option.id||option));
              if(prior[key])input.value=prior[key];
            }else if(key==='free'){input.type='checkbox';input.checked=!!prior.free;}
            else{input.type='number';input.min='0';input.value=prior[key]??'';}
            controls[key]=input;label.append(input);group.append(label);
          }
          const diff=node('p');group.append(diff);
          offers.push(()=>{
            const price={id:variant.id};
            for(const [key,input] of Object.entries(controls)){
              if(key==='free'){if(input.checked)price.free=true;}
              else if(input.value)price[key]=input.type==='number'?Number(input.value):input.value;
            }
            const before=native.filter(p=>p.currency===price.currency&&!p.restricted&&
              p.region===(price.region||null)&&p.list===(price.list||null));
            diff.textContent='Native '+(before.length===1?before[0].amount??'unknown':'unknown')+' ? proposed '+(price.amount??'unchanged');
            return price.amount===undefined?null:price;
          });
        }
        pricing.append(group);
      }
    }
    const promoInputs={};
    if(id&&row.pricing&&original.variants?.length){
      const block=node('fieldset');block.append(node('legend','Native draft price list / USD'));
      for(const key of ['variant','amount','start','end']){
        const label=node('label',key==='amount'?'Promotion cents':key);
        const input=node(key==='variant'?'select':'input');
        if(key==='variant')for(const variant of original.variants)input.add(new Option(variant.sku,variant.id));
        else input.type=key==='amount'?'number':'datetime-local';
        promoInputs[key]=input;label.append(input);block.append(label);
      }
      if(original.priceList)block.append(node('p','Last draft list '+original.priceList));
      pricing.append(block);
    }
    const inventory=node('fieldset');inventory.hidden=true;
    inventory.append(node('legend','Medusa inventory'));
    const stockTab=button('Inventory',()=>{
      for(const group of form.querySelectorAll(':scope > fieldset'))group.hidden=group!==inventory;
      for(const tab of nav.children)tab.setAttribute('aria-pressed',String(tab===stockTab));
    });
    nav.append(stockTab);form.append(inventory);
    if(!id||!row.inventory?.items.length)inventory.append(node('p','Stock unknown. Verify the native inventory link.'));
    else{
      for(const v of row.inventory.items){
        inventory.append(node('h4',v.sku+' ? available '+(v.available??'unknown')),
          node('p','Backorders '+(v.backorder?'allowed':'disabled')));
        for(const level of v.locations){
          const count=node('input');count.type='number';count.min=level.reserved;count.value=level.stocked;
          const adjust=async change=>{
            try{
              const response=await api('products/'+id+'/adjust',{method:'POST',body:JSON.stringify(change)});
              status.textContent='Count '+response.state+'. Reload to inspect changes.';
            }catch(error){status.textContent=error.message;}
          };
          field('Count at '+level.location,count,inventory);
          inventory.append(button('Confirm physical count',()=>{
            if(!reason.reportValidity()||!count.value||!count.reportValidity())return;
            if(confirm('Apply the counted quantity to native inventory?'))adjust({operation:crypto.randomUUID(),revision:row.revision,
              variant:v.id,location:level.location,before:level.stocked,reserved:level.reserved,after:Number(count.value),reason:reason.value});
          }));
          for(const item of row.adjustments.filter(a=>a.request.variant===v.id&&a.request.location===level.location)){
            inventory.append(node('p',item.actor+' / '+item.created_at+' / '+item.request.before+' to '+item.request.after+' / '+item.state));
            if(item.state==='checking')inventory.append(button('Recheck count',()=>adjust({...item.request,operation:item.operation})));
          }
        }
        for(const level of v.locations)inventory.append(node('p',level.location+' ? stocked '+level.stocked+
          ' ? reserved '+level.reserved+' ? available '+level.available));
      }
      const details=node('details');
      details.append(node('summary','Observed inventory changes'));
      for(const event of row.inventory.history)details.append(node('p',event.observed_at+' ? '+
        event.snapshot.map(v=>v.sku+' '+(v.available??'unknown')).join(', ')));
      const link=node('a','Open stock reconciliation');link.href='/admin/inventory';
      inventory.append(details,link);
    }
    const media=node('fieldset'),library=node('div'),selection=node('div'),message=node('p');
    const gallery=structuredClone(original.gallery||[]);
    media.hidden=true;
    const mediaTab=button('Media',()=>{
      for(const group of form.querySelectorAll(':scope > fieldset'))group.hidden=group!==media;
      for(const tab of nav.children)tab.setAttribute('aria-pressed',String(tab===mediaTab));
      if(id)assets({action:'list'});
    });
    nav.append(mediaTab);form.append(media);
    media.append(node('legend','Private originals'));
    const file=node('input'),rights=node('input'),x=node('input'),y=node('input');
    file.type='file';file.accept='image/jpeg,image/png,image/webp';
    for(const axis of [x,y]){axis.type='number';axis.min='0';axis.max='100';axis.value='50';}
    function field(title,input,wrap=media){
      const label=node('label',title);label.append(input);wrap.append(label);
    }
    function draw(){
      selection.replaceChildren();
      gallery.forEach((item,i)=>{
        const line=node('div'),role=node('select'),alt=node('input'),variant=node('select');
        line.append(node('strong',(i+1)+' ? '+item.asset.slice(0,12)));
        for(const r of ['primary','detail','decorative'])role.add(new Option(r,r));
        role.value=item.role;alt.value=item.alt;
        variant.add(new Option('All variants',''));
        for(const v of original.variants||[])variant.add(new Option(v.sku,v.id));
        variant.value=item.variant||'';
        role.onchange=()=>{item.role=role.value;if(item.role==='decorative')item.alt=alt.value='';};
        alt.oninput=()=>{item.alt=alt.value;};
        variant.onchange=()=>{if(variant.value)item.variant=variant.value;else delete item.variant;};
        field('Role',role,line);field('Alternative text',alt,line);field('Variant',variant,line);
        if(i)line.append(button('Move up',()=>{gallery.splice(i,1);gallery.splice(i-1,0,item);draw();form.oninput();}));
        line.append(button('Remove assignment',()=>{gallery.splice(i,1);draw();form.oninput();}));
        selection.append(line);
      });
    }
    async function assets(input){
      try{
        const result=await api('products/'+id+'/assets',{method:'POST',body:JSON.stringify(input)});
        if(input.action!=='list'){
          message.textContent=result.duplicate?'Already in library':'Recorded';
          return assets({action:'list'});
        }
        library.replaceChildren();
        for(const asset of result.items){
          const line=node('p',asset.filename+' ? '+asset.width+' ? '+asset.height+' ? '+asset.rights+' ? '+asset.sizes.join(', '));
          line.append(button('Review crop',async()=>{
            try{
              const {thumbnail}=await api('products/'+id+'/assets',{method:'POST',body:JSON.stringify({action:'thumbnail',asset:asset.asset})});
              const bitmap=await createImageBitmap(new Blob([Uint8Array.from(atob(thumbnail),c=>c.charCodeAt(0))],{type:'image/webp'}));
              const canvas=node('canvas');
              canvas.setAttribute('role','img');canvas.setAttribute('aria-label','Crop of '+asset.filename);
              canvas.width=canvas.height=Math.min(bitmap.width,200);
              canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height);
              bitmap.close();line.querySelector('canvas')?.remove();line.prepend(canvas);
            }catch{message.textContent='Crop unavailable. Check the CMS connection.';}
          }));
          line.append(asset.approved?button('Assign',()=>{
            if(!gallery.some(g=>g.asset===asset.asset)){
              gallery.push({asset:asset.asset,role:gallery.length?'detail':'primary',alt:''});draw();form.oninput();
            }
          }):button('Approve rights',()=>assets({action:'approve',asset:asset.asset})));
          library.append(line);
        }
      }catch(error){message.textContent=error.message;}
    }
    if(!id)media.append(node('p','Save a draft before uploading media.'));
    else{
      field('Original (up to 2 MB)',file);field('Rights evidence',rights);field('Crop X %',x);field('Crop Y %',y);
      media.append(button('Upload for review',()=>{
        const original=file.files[0];
        if(!original||original.size>2000000||!rights.value.trim()){message.textContent='Choose an original and provide rights evidence.';return;}
        const reader=new FileReader();
        reader.onload=()=>assets({action:'upload',filename:original.name,rights:rights.value,
          x:Number(x.value),y:Number(y.value),bytes:reader.result.split(',')[1]});
        reader.readAsDataURL(original);
      }),message,library,selection);
      draw();
    }
    const languages=node('fieldset'),locale=node('input'),translated=node('div');
    languages.hidden=true;
    const localeTab=button('Languages',()=>{
      for(const group of form.querySelectorAll(':scope > fieldset'))group.hidden=group!==languages;
      for(const tab of nav.children)tab.setAttribute('aria-pressed',String(tab===localeTab));
    });
    nav.append(localeTab);form.append(languages);
    languages.append(node('legend','Localized content'),node('p','An unchecked empty field is untranslated. Check Empty to intentionally omit a field.'));
    field('Locale (en, de, fr-CA)',locale,languages);
    const translationControls=new Map();
    let editing=null;
    function loadLanguage(){
      const code=locale.value.trim();
      if(!/^[a-z]{2}(-[A-Z]{2})?$/.test(code)){locale.focus();return;}
      editing=code;translated.replaceChildren(node('h4',code));translationControls.clear();
      const prior=original.translations?.[code]?.content||{};
      for(const [key,name] of Object.entries(localizedFields)){
        const text=node('textarea'),empty=node('input');empty.type='checkbox';
        text.value=prior[key]||'';empty.checked=prior[key]==='';
        field(name,text,translated);field('Empty '+name,empty,translated);
        text.oninput=()=>{empty.checked=false;};
        empty.onchange=()=>{if(empty.checked)text.value='';};
        translationControls.set(key,{text,empty});
      }
    }
    for(const code of Object.keys(original.translations||{}))languages.append(button(code,()=>{locale.value=code;loadLanguage();}));
    if(id)languages.append(button('Edit language',loadLanguage),translated);
    else languages.append(node('p','Save a native product first.'));
    if(id&&row.routes?.length){
      const routes=node('details');
      routes.append(node('summary','Private URL and redirect preview'));
      for(const r of row.routes)routes.append(node('p',r.path+(r.redirect?' ? '+r.redirect:' ? current')));
      for(const p of row.discovery?.pages||[])routes.append(node('p',p.path+' ? canonical '+(p.canonical||'unverified')+
        ' ? intended '+(p.intended.index?'index':'noindex')+' ? enforced '+p.robots+' ? observed unknown'));
      for(const issue of row.discovery?.issues||[])routes.append(node('p',issue.reason));
      form.append(routes);
    }
    if(row?.preview&&id){
      const schema=node('fieldset');schema.hidden=true;
      schema.append(node('legend','Schema ? saved revision'),node('pre',JSON.stringify(row.preview.schema,null,2)));
      const schemaTab=button('Schema',()=>{
        for(const group of form.querySelectorAll(':scope > fieldset'))group.hidden=group!==schema;
        for(const tab of nav.children)tab.setAttribute('aria-pressed',String(tab===schemaTab));
      });
      nav.append(schemaTab);form.append(schema);
    }
    if(id&&row.links){
      const links=node('fieldset');links.hidden=true;
      const crumbs=node('nav');crumbs.setAttribute('aria-label','Breadcrumb');
      function target(label,params){
        const a=node('a',label);a.href='/admin/products?'+new URLSearchParams(params);
        return a;
      }
      crumbs.append(target('Products',{}));
      if(original.category)crumbs.append(target(original.category,{category:original.category}));
      for(const collection of (original.collections||'').split(',').map(s=>s.trim()).filter(Boolean))
        crumbs.append(target(collection,{collection}));
      crumbs.append(node('span',original.name||id));
      links.append(crumbs);
      links.append(node('legend','Internal links ? English draft'),
        node('p',row.links.orphan?'Unreachable from a category or collection':'Projected depth '+row.links.depth));
      if(row.links.cycle)links.append(node('p','Circular relationship'));
      for(const broken of row.links.broken)links.append(node('p','Missing target '+broken));
      for(const [name,items] of [['Related',row.links.related],['Suggested',row.links.suggested],['Approved guides and comparisons',row.links.resources]]){
        links.append(node('h4',name));
        for(const item of items)links.append(target(item.name+' / '+item.path+' / '+item.id,{q:item.id}));
      }
      links.append(button('Edit localized relationships',()=>localeTab.click()));
      const linkTab=button('Internal links',()=>{
        for(const group of form.querySelectorAll(':scope > fieldset'))group.hidden=group!==links;
        for(const tab of nav.children)tab.setAttribute('aria-pressed',String(tab===linkTab));
      });
      nav.append(linkTab);form.append(links);
    }
    if(id&&row.readiness){
      const review=node('fieldset');review.hidden=true;
      review.append(node('legend','Private readiness and feed preview'));
      for(const report of row.readiness){
        review.append(node('h4',report.locale+(report.ready?' ? Ready for review':' ? Blocked')));
        for(const issue of report.issues){
          const jump=()=>{const c=controls.get(issue.field);
            if(c){c.select();c.input.focus();return;}
            (issue.field==='gallery'?mediaTab:issue.field==='prices'?priceTab:issue.field==='inventory'?stockTab:
              issue.field==='related'?localeTab:matrixTab).click();
          };
          if(issue.severity==='warning')review.append(button('Acknowledge '+issue.field,async()=>{
            if(!reason.reportValidity())return;
            try{
              const result=await api('products/'+id+'/release',{method:'POST',body:JSON.stringify({
                action:'exception',operation:crypto.randomUUID(),revision:row.revision,locale:report.locale,
                field:issue.field,reason:reason.value})});
              status.textContent=result.state;
            }catch(error){status.textContent=error.message;}
          }));
          review.append(button(issue.owner+' / '+issue.severity+' / '+issue.reason+' / '+issue.remedy,jump));
        }
        review.append(node('pre',JSON.stringify({feed:report.feed,sitemap:report.sitemap},null,2)));
      }
      const reviewTab=button('Product feeds',()=>{
        for(const group of form.querySelectorAll(':scope > fieldset'))group.hidden=group!==review;
        for(const tab of nav.children)tab.setAttribute('aria-pressed',String(tab===reviewTab));
      });
      nav.append(reviewTab);form.append(review);
    }
    if(id){
      const performance=node('fieldset');performance.hidden=true;
      performance.append(node('legend','Local lab results'),node('pre',row.inspection?
        JSON.stringify(row.inspection,null,2):'No local browser inspection for the active revision.'));
      const performanceTab=button('Performance',()=>{
        for(const group of form.querySelectorAll(':scope > fieldset'))group.hidden=group!==performance;
        for(const tab of nav.children)tab.setAttribute('aria-pressed',String(tab===performanceTab));
      });
      nav.append(performanceTab);form.append(performance);
    }
    if(id){
      const reports=node('fieldset'),output=node('pre','No authorized performance data loaded. Null means unavailable.');
      reports.hidden=true;
      const tab=button('Analytics',()=>{
        for(const group of form.querySelectorAll(':scope > fieldset'))group.hidden=group!==reports;
        for(const other of nav.children)other.setAttribute('aria-pressed',String(tab===other));
      });
      reports.append(node('legend','Search Console, Merchant Center and CrUX'),button('Read configured reports',async()=>{
        try{output.textContent=JSON.stringify(await api('products/'+id+'/reports'),null,2);}
        catch(error){output.textContent=error.message;}
      }),output);nav.append(tab);form.append(reports);
    }
    function values(){
      const data=Object.fromEntries([...controls].filter(([,c])=>c.input.value.trim()).map(([key,{input}])=>
        [key,input.type==='number'?Number(input.value):input.value.trim()]));
      if(records.length)data.variants=records.map(read=>read());
      if(editing){
        const content={};
        for(const [key,{text,empty}] of translationControls)if(text.value.trim()||empty.checked)
          content[key]=empty.checked?'':text.value.trim();
        if(Object.keys(content).length)data.translation={locale:editing,content};
      }
      if(id&&JSON.stringify(gallery)!==JSON.stringify(original.gallery||[]))data.gallery=gallery;
      const proposals=offers.map(read=>read()).filter(Boolean);
      if(proposals.length&&JSON.stringify(proposals)!==JSON.stringify(original.prices))data.prices=proposals;
      if(promoInputs.amount?.value){
        const iso=input=>input.value?new Date(input.value).toISOString():'';
        data.promotion={variant:promoInputs.variant.value,amount:Number(promoInputs.amount.value),
          start:iso(promoInputs.start),end:iso(promoInputs.end)};
      }
      return data;
    }
    const reason=node('input'),label=node('label','Reason for change');
    reason.required=true;label.append(reason);
    const save=node('button','Save draft');
    form.id='product-draft';
    save.setAttribute('form',form.id);
    save.hidden=save.disabled=readOnly;
    form.append(label);
    const modes=node('div',undefined,'preview-modes'),snippet=node('div',undefined,'snippet');
    const full=node('details'),review=node('div'),modeHeading=node('h4','Search preview');
    modes.setAttribute('role','group');
    modes.setAttribute('aria-label','Preview format');
    let mode='Desktop';
    for(const format of ['Desktop','Mobile','Social']){
      modes.append(button(format,()=>{mode=format;renderSnippet(values());}));
    }
    inspector.append(modeHeading,modes,snippet,full,review);
    function renderSnippet(data){
      const metadata=resolveMetadata(data);
      for(const control of modes.children)control.setAttribute('aria-pressed',String(control.textContent===mode));
      modeHeading.textContent=mode==='Social'?'Social preview':'Search preview';
      const sample=mode==='Social'?{title:metadata.socialTitle,description:metadata.socialDescription}
        :searchPreview(data,mode.toLowerCase());
      snippet.replaceChildren(node('strong',sample.title||'Title missing'),node('p',sample.description||'Description missing'));
      full.hidden=!metadata.title&&!metadata.description;
      full.replaceChildren(node('summary','Full search metadata'),
        node('strong',metadata.title||'Title missing'),node('p',metadata.description||'Description missing'));
      const sources=[!data.title&&data.name&&'name',!data.meta&&(data.summary?'summary':data.description&&'description')].filter(Boolean);
      if(sources.length)full.append(node('small','Inherited from product '+sources.join(' and ')+'.'));
    }
    function preview(){
      const data=values(),report=inspect(data);
      renderSnippet(data);
      review.replaceChildren();
      const issues=[...report.issues,...(id?row.overlap?.en||[]:[])];
      if(issues.length)review.append(node('h4','Review items ('+issues.length+')'));
      for(const issue of issues){
        const field=controls.get(issue.field);
        const fix=button(issue.reason+' — '+issue.remedy,()=>{
          if(field){field.select();field.input.focus();}else if(issue.field==='translation')localeTab.click();else if(issue.field==='prices')priceTab.click();else matrixTab.click();
        });
        fix.prepend(node('span',issue.severity,issue.severity==='blocker'?'blocker':'warning'));
        review.append(fix);
      }
    }
    let operation=crypto.randomUUID();
    form.oninput=()=>{operation=crypto.randomUUID();dirty=true;preview();};
    async function submit(archive){
      if(!reason.reportValidity())return;
      const patch=values();
      if(id)for(const key of Object.keys(patch))if(key==='variants'?patch[key].length===(original.variants||[]).length&&patch[key].every((v,i)=>{
          const old=original.variants[i];
          return ['id','sku','gtin','mpn','media','width','height','length','weight'].every(k=>v[k]===old[k])&&!!v.retired===!!old.retired&&
            JSON.stringify(v.options)===JSON.stringify(old.options);
        }):patch[key]===original[key])delete patch[key];
      const change={operation,revision:id?row.revision:0,reason:reason.value,
        ...(archive?{action:'archive'}:{patch}),...(duplicate?{source:row.id,sourceRevision:row.revision}:{})};
      save.disabled=true;
      try{
        await api(id?'products/'+id:'products',{method:id?'PATCH':'POST',body:JSON.stringify(change)});
        if(form.isConnected){close(true);await refresh();}
      }catch(error){
        status.textContent=error.message;save.disabled=false;
        if(id&&/revision conflict/i.test(error.message)){
          const latest=await api('products/'+id).catch(()=>null);
          if(!latest||!form.isConnected)return;
          const compare=node('section');
          compare.append(node('h4','Review changes against revision '+latest.revision));
          const chosen=[];
          for(const [key,value] of Object.entries(patch)){
            const label=node('label','Keep my '+key+' '+JSON.stringify(value)+' / saved '+JSON.stringify(latest.fields[key]??null));
            const keep=node('input');keep.type='checkbox';
            keep.checked=JSON.stringify(original[key])===JSON.stringify(latest.fields[key]);
            label.prepend(keep);compare.append(label);chosen.push([key,keep]);
          }
          compare.append(button('Apply checked fields to this revision',async()=>{
            if(!reason.reportValidity())return;
            const patch=Object.fromEntries(chosen.filter(([,keep])=>keep.checked).map(([key])=>[key,change.patch[key]]));
            try{
              await api('products/'+id,{method:'PATCH',body:JSON.stringify({operation:crypto.randomUUID(),
                revision:latest.revision,patch,reason:reason.value})});
              if(form.isConnected){close(true);await refresh();}
            }catch(failure){status.textContent=failure.message;}
          }),button('Discard edits and reload',()=>{close(true);render(latest);}));
          status.append(compare);
        }
      }
    }
    form.onsubmit=event=>{event.preventDefault();submit(false);};
    if(id){
      const history=node('fieldset');history.hidden=true;
      history.append(node('legend','History and private review'),node('p','Current revision '+row.revision+' / '+(row.release?.state||row.status)));
      const due=node('input');due.type='datetime-local';field('Optional activation time',due,history);
      const reviewAction=!row.release?'submit':row.release.state==='review'?'approve':row.release.state==='retry'?'retry':null;
      if(row.release?.fault)history.append(node('p',row.release.fault));
      if(reviewAction)history.append(button(reviewAction+' private revision',async()=>{
        if(!reason.reportValidity())return;
        try{
          const result=await api('products/'+id+'/release',{method:'POST',body:JSON.stringify({
            action:reviewAction,revision:row.revision,operation:row.release?.operation||operation,reason:reason.value,
            due:due.value?new Date(due.value).toISOString():null})});
          status.textContent=result.state+' '+(result.fault||'')+' / reload to view current history';
        }catch(error){status.textContent=error.message;}
      }));
      for(const entry of row.history)history.append(node('p',entry.created_at+' / r'+entry.revision+' / '+entry.actor+' / '+entry.changed.join(', ')));
      if(row.history.length>1){
        const prior=node('select');
        for(const entry of row.history.slice(1))prior.add(new Option('Revision '+entry.revision,entry.revision));
        field('Previous editorial values',prior,history);
        history.append(button('Restore prior fields as a new draft',async()=>{
          if(!reason.reportValidity())return;
          try{
            await api('products/'+id,{method:'PATCH',body:JSON.stringify({action:'restore',from:Number(prior.value),
              reason:reason.value,operation:crypto.randomUUID(),revision:row.revision})});
            if(form.isConnected){close(true);await refresh();}
          }catch(error){status.textContent=error.message;}
        }));
      }
      const historyTab=button('History',()=>{
        for(const group of form.querySelectorAll(':scope > fieldset'))group.hidden=group!==history;
        for(const tab of nav.children)tab.setAttribute('aria-pressed',String(tab===historyTab));
      });
      nav.append(historyTab);form.append(history);
    }
    const main=node('div');
    const reusable=['category','type','collections','tags','shipping','brand','vendor','attributes','compatibility','sizing','returns','delivery','intent'];
    const templates=presetPanel({api,node,kind:'template',
      read:()=>Object.fromEntries(Object.entries(values()).filter(([key])=>reusable.includes(key))),
      apply:settings=>{
        for(const [key,value] of Object.entries(settings))if(reusable.includes(key))controls.get(key).input.value=value;
        form.oninput();
      }});
    if(id&&original.category&&row.categoryState){
      const state=row.categoryState;
      main.append(button((state.archived?'Restore':'Archive')+' category '+original.category,async()=>{
        if(!reason.reportValidity()||!confirm('Change this category for all products?'))return;
        try{
          await api('products/category',{method:'POST',body:JSON.stringify({operation:crypto.randomUUID(),
            category:original.category,archived:!state.archived,revision:state.revision,reason:reason.value})});
          status.textContent='Category updated. Reload for revised checks.';
        }catch(error){status.textContent=error.message;}
      }));
    }
    const previewPage=id&&row.discovery?.pages?.find(p=>p.canonical);
    if(previewPage){
      const link=node('a','Preview approved private page');link.href=previewPage.canonical;link.target='_blank';link.rel='noopener noreferrer';
      main.append(link);
    }
    if(id)main.append(button('Archive',()=>{if(confirm('Archive this proposal?'))submit(true);}));
    const closeButton=button('Close',()=>refresh());
    closeButton.className='secondary';
    $('editor-actions').append(closeButton,save);
    const templatePanel=node('div',undefined,'surface');
    templatePanel.append(templates);
    inspector.className='surface inspector';
    $('editor-extra').append(templatePanel,inspector);
    main.append(status,form);
    host.append(heading,nav,main);
    preview();
  }
  return {render,close};
}
