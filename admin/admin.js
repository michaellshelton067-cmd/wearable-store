import {adminRoute} from '/routes.mjs';
import {setupProducts} from '/products.js';
import {setupOperations} from '/payment-operations.js';
import {setupCustomers} from '/customers.js';
const screens=document.getElementById('admin-screens').content;
const controls=new Map(Array.from(screens.querySelectorAll('[id]'),el=>[el.id,el]));
if(location.hostname==='127.0.0.1'){
 for(const label of document.querySelectorAll('.local-port'))label.textContent='Local server · Port '+location.port;
}
const $=id=>document.getElementById(id)||controls.get(id);
let readOnly=true,token='',rows=[],selected=null;const edit=$('edit'),fmt=v=>v===null?'—':(v/100).toFixed(2);const moneyFields=['price_cents','cost_cents','shipping_cents','fees_cents','ads_cents','returns_reserve_cents'];
function paymentProof(){
 const staff=$('payment-staff'),proof=$('payment-proof');
 if(!staff?.value)return {};
 const headers={'X-Payment-Staff':staff.value.trim(),'X-Payment-Proof':proof.value.trim()};
 proof.value='';
 return headers;
}
const api=async(path,opts={})=>{const r=await fetch('/api/admin/'+path,{...opts,headers:{...(/^(products|variants|media|editorial|catalog)([?\/]|$)/.test(path)&&$('product-staff').value?{'X-Product-Staff':$('product-staff').value.trim()}:{}),...(opts.method==='POST'&&path.startsWith('payments')&&!path.endsWith('/search')?paymentProof():{}),Authorization:token?'Bearer '+token:'','Content-Type':'application/json'}});const data=await r.json();if(!r.ok)throw Error(data.error);return data;};
function node(tag,text,cls){const el=document.createElement(tag);if(text!==undefined)el.textContent=text;if(cls)el.className=cls;return el;}
function render(){const q=$('search').value.toLowerCase(),f=$('finish').value;$('rows').replaceChildren();for(const v of rows.filter(v=>(!f||v.finish===f)&&`${v.sku} ${v.finish} ${v.size}`.toLowerCase().includes(q))){const tr=node('tr');for(const value of [v.sku,v.finish,v.size,v.stock_quantity??'—',fmt(v.retail_price_cents),v.gtin??'—'])tr.append(node('td',value));const cell=node('td'),btn=node('button',readOnly?'View':'Edit');btn.type='button';btn.onclick=()=>go('/admin/variants/edit?sku='+encodeURIComponent(v.sku));cell.append(btn);tr.append(cell);$('rows').append(tr);}}
const variantFields=['gtin','stock_quantity','retail_price_cents','supplier_cost_cents','source_note'];
function select(v){
 selected=v;
 $('selection').textContent=v.sku+' · Revision '+v.revision;
 edit.querySelector('fieldset').disabled=readOnly;
 for(const k of variantFields){
  const input=edit.elements[k];
  input.disabled=!Object.hasOwn(v,k);
  input.value=v[k]==null?'':k.endsWith('_cents')?fmt(v[k]):v[k];
 }
 $('editstatus').textContent='';
}
let catalogRequest=0;
async function loadCatalog(){
 const request=++catalogRequest;
 const d=await api('catalog');
 if(request!==catalogRequest)return;
 rows=d.rows;
 const currentFinish=$('finish').value;
 $('finish').replaceChildren(new Option('All finishes',''),...Array.from(new Set(rows.map(v=>v.finish))).map(v=>new Option(v,v)));
 $('finish').value=currentFinish;
 $('stats').replaceChildren();
 for(const [label,val,route] of [
  ['Draft variants',d.count,'products'],['GTIN entered',d.gtin_entered,'variants'],
  ['Stock entered',d.stock_entered,'inventory'],['Price entered',d.price_entered,'payments'],
  ['Cost entered',d.cost_entered,'margins']
 ]){
  const card=node('div',undefined,'stat'),marker=node('div',undefined,'metric-icon');
  marker.append(document.querySelector('aside a[href="/admin/'+route+'"] svg').cloneNode(true));
  card.append(node('span',label),node('b',val??'—'),marker);
  $('stats').append(card);
 }
 render();
}
async function loadAudit(){const events=await api('audit');$('events').replaceChildren(...(events.length?events.map(e=>node('div',`${e.created_at} · ${e.kind} ${e.sku??e.page_id} · rev ${e.new_revision} · ${JSON.parse(e.changed_fields).join(', ')||'no field changes'}`,'event')):[node('p','No edits recorded.')]));}
$('connect').onclick=async()=>{
 $('connect').disabled=true;
 token=$('token').value.trim()||'session';
 try{
  const {role}=await api('session');
  readOnly=role!=='editor';
  $('session-role').textContent=readOnly?'Read-only':'Editor session';
  for(const field of screens.querySelectorAll('#seo-form input,#seo-form textarea,#seo-save,#media-view,#media-alt,#media-caption,#media-form button')){
   field.disabled=readOnly;
  }
  const features=readOnly?{}:await api('features').catch(()=>({}));
  products=setupProducts({api,$,node,go,readOnly});
  if(!readOnly)setupOperations({node,$,token});
  if(features.customers)customers=setupCustomers({api,node,$,go});
  $('login').hidden=true;
  $('workspace').hidden=false;
  $('sidebar').hidden=false;
  $('menu').hidden=false;
  $('token').value='';
  initializeScreens();
 }catch(e){
  token='';$('token').value='';
  if(!$('workspace').hidden){location.replace('/admin');return;}
  $('connection').textContent='Could not connect. Check your token and try again.';
  $('token').focus();
 }
 finally{$('connect').disabled=false;}
};
$('search').oninput=render;$('finish').onchange=render;$('reload').onclick=()=>loadCatalog().catch(e=>$('screen-error').textContent=e.message);
edit.onsubmit=async e=>{
 e.preventDefault();
 if(!selected||readOnly)return;
 const patch={revision:selected.revision};
 for(const k of variantFields){
  if(edit.elements[k].disabled)continue;
  const x=edit.elements[k].value.trim();
  patch[k]=x===''?null:k.endsWith('_cents')?Math.round(Number(x)*100):k==='stock_quantity'?Number(x):x;
 }
 const request=screenRequest;
 try{
  const v=await api('variants/'+selected.sku,{method:'PATCH',body:JSON.stringify(patch)});
  if(request!==screenRequest)return;
  select(v);
  unsaved=false;
  $('editstatus').textContent='Draft saved.';
  await loadCatalog();
 }catch(e){if(request===screenRequest)$('editstatus').textContent=e.message;}
};
for(const k of moneyFields){const l=node('label',k.replace('_cents','').replaceAll('_',' ')+' (USD)'),input=node('input');input.name=k;input.type='number';input.min='0';input.step='.01';input.required=true;l.append(input);$('calcfields').append(l);}
$('calc').onsubmit=async e=>{e.preventDefault();try{const d=await api('contribution',{method:'POST',body:JSON.stringify(Object.fromEntries(moneyFields.map(k=>[k,Math.round(Number(e.target.elements[k].value)*100)])))});$('result').textContent=`Contribution: $${fmt(d.contribution_cents)} · Break-even CAC: ${d.break_even_cac_cents===null?'N/A':'$'+fmt(d.break_even_cac_cents)} · Break-even ROAS: ${d.break_even_roas===null?'N/A':d.break_even_roas.toFixed(2)+'x'}`;}catch(e){$('result').textContent=e.message;}};
let editorialRows=[];const seoForm=$('seo-form');
function previewEditorial(){
 const title=seoForm.elements.title.value.trim();
 const description=seoForm.elements.description.value.trim();
 $('seo-heading').textContent=title||'Page title';
 $('seo-copy').textContent=description||'Your meta description will appear here.';
 $('seo-length').textContent='Title '+title.length+' / 120 · Description '+description.length+' / 320';
}
seoForm.addEventListener('input',previewEditorial);
function showEditorial(){
 if(current==='editorial')unsaved=false;
 const r=editorialRows.find(p=>p.page_id===$('seo-page').value);
 if(!r)return;
 for(const k of ['title','description','keyword','review_note'])seoForm.elements[k].value=r[k]??'';
 $('seo-path').textContent=r.path;
 $('seo-status').textContent='Draft revision '+r.revision+' · '+r.path;
 previewEditorial();
}
async function loadMediaPages(){
 const p=await api('editorial');
 if(!$('media-page').options.length){
  $('media-page').replaceChildren(...p.map(x=>new Option(x.page_id,x.page_id)));
 }
 await loadMedia();
}
async function loadEditorial(){
 const p=await api('editorial'),previous=$('seo-page').value;
 editorialRows=p;
 $('seo-page').replaceChildren(...p.map(x=>new Option(x.path,x.page_id)));if(p.some(x=>x.page_id===previous))$('seo-page').value=previous;showEditorial();
}
async function loadWorkspace(){
 const w=await api('workspace');
 const summary=$('health-summary');
 summary.replaceChildren();
 for(const [name,count,total] of [['Product variants',w.fields_complete,w.total],['Editorial drafts',w.editorial_filled,w.editorial_count]]){
  const label=node('label',name);
  label.append(node('strong',count+' / '+total));
  const bar=node('progress');
  bar.max=Math.max(total,1);bar.value=count;
  label.append(bar);summary.append(label);
 }
 const states={not_connected:'Not connected',connected_read_only:'Connected',database_only:'Database only',unavailable:'Unavailable'};
 $('integration-status').replaceChildren(...w.integrations.map(i=>{
  const row=node('div',undefined,'integration');
  const label=node('div',i.name);
  if(Number.isInteger(i.matched_variants))label.append(node('small',i.matched_variants+'/'+i.expected_variants+' matched variants'));
  if(typeof i.reconciled==='boolean')label.append(node('small',i.reconciled?'Exact draft catalog verified':'Reconciliation incomplete'));
  if(Number.isInteger(i.editorial_records))label.append(node('small',i.editorial_records+' editorial records'));
  const status=node('span',states[i.status]||'Unknown');
  if(i.status==='connected_read_only')status.className='connected';
  row.append(label,status);return row;
 }));
}
$('seo-page').onchange=showEditorial;
seoForm.onsubmit=async e=>{e.preventDefault();const r=editorialRows.find(p=>p.page_id===$('seo-page').value);if(!r)return;const patch={revision:r.revision};for(const k of ['title','description','keyword','review_note'])patch[k]=seoForm.elements[k].value;try{await api('editorial/'+r.page_id,{method:'PATCH',body:JSON.stringify(patch)});await loadEditorial();$('seo-status').textContent='Editorial draft saved locally.';}catch(e){$('seo-status').textContent=e.message;}};

async function loadOrders(){
 $('order-stats').replaceChildren();$('order-rows').replaceChildren();
 try{const d=await api('orders');if(d.status!=='database_only'){$('orders-status').textContent=d.status==='not_connected'?'Medusa order database not connected.':'Order data unavailable.';return;}
 $('orders-status').textContent=d.summary.orders===0?'Verified: no orders yet.':'Verified database snapshot · up to 50 recent orders.';
 for(const [label,value] of [['Orders',d.summary.orders],['Pending',d.summary.pending],['Canceled',d.summary.canceled],['Fulfillments',d.summary.fulfillments],['Shipped',d.summary.shipped],['Delivered',d.summary.delivered],['Inventory items',d.summary.inventory_items],['Stock levels',d.summary.inventory_levels]]){const card=node('div',undefined,'stat');card.append(node('b',value),node('span',label));$('order-stats').append(card);}
 for(const o of d.orders){const tr=node('tr');for(const v of ['#'+o.order_number,o.status,new Date(o.created_at).toLocaleString(),o.fulfillments,o.shipped,o.delivered])tr.append(node('td',v));$('order-rows').append(tr);}
 }catch{$('orders-status').textContent='Order data unavailable.';}
}
$('orders-refresh').onclick=()=>loadOrders();

$('seo-refresh').onclick=async()=>{ $('seo-check-stats').replaceChildren();$('seo-check-rows').replaceChildren();$('seo-blockers').replaceChildren();try{const d=await api('seo/readiness');$('seo-check-status').textContent=d.fields_complete+'/'+d.variant_count+' locally complete · '+d.eligible_count+' eligible for submission';for(const [k,v] of Object.entries(d.counts)){const card=node('div',undefined,'stat');card.append(node('b',v),node('span',k));$('seo-check-stats').append(card);}for(const b of d.blockers)$('seo-blockers').append(node('div',b,'event'));for(const v of d.variants){const tr=node('tr');for(const x of [v.sku,v.missing.join(', ')||'None','Blocked'])tr.append(node('td',x));$('seo-check-rows').append(tr);}}catch{$('seo-check-status').textContent='Readiness check unavailable.';}};
$('schema-preview').onclick=async()=>{const out=$('schema-output');try{const d=await api('seo/structured-data');out.textContent=JSON.stringify(d.data,null,2);out.hidden=false;}catch{out.textContent='Preview unavailable.';out.hidden=false;}};

$('cms-compare').onclick=async()=>{try{const d=await api('editorial/sync-preview');$('cms-compare-status').textContent=d.creates.length+' proposed creates · '+d.unchanged.length+' unchanged · '+d.conflicts.length+' conflicts · '+d.blocked.length+' blocked. No records changed.';}catch{$('cms-compare-status').textContent='Private Payload CMS unavailable; no records changed.';}};

let mediaVersions=[],mediaRequest=0;
function showVersion(){
 if(current==='media')unsaved=false;
 const record=mediaVersions[$('media-history').selectedIndex];
 if(!record)return;
 $('media-view').value=record.view;
 $('media-alt').value=record.alt;
 $('media-caption').value=record.caption;
 $('media-status').textContent='Current revision '+mediaVersions[0].revision;
}
async function loadMedia(){
 const request=++mediaRequest;
 $('media-fields').disabled=true;
 $('media-status').textContent='Loading revisions...';
 try{
  const {versions,views}=await api('media/'+$('media-page').value);
  if(request!==mediaRequest)return;
  mediaVersions=versions;
  $('media-history').replaceChildren(...versions.map(v=>new Option(
   v.revision?'Revision '+v.revision+' / '+new Date(v.created_at).toLocaleString():'Original schematic',v.revision)));
  $('media-view').replaceChildren(...views.map(v=>new Option(v,v)));
  showVersion();
  $('media-fields').disabled=false;
 }catch(error){
  if(request===mediaRequest)$('media-status').textContent=error.message;
 }
}
$('media-page').onchange=loadMedia;
$('media-reload').onclick=loadMedia;
$('media-history').onchange=showVersion;
$('media-form').onsubmit=async event=>{
 event.preventDefault();
 const patch={revision:mediaVersions[0].revision,view:$('media-view').value,
  alt:$('media-alt').value,caption:$('media-caption').value};
 $('media-fields').disabled=$('media-page').disabled=$('media-reload').disabled=true;
 try{
  await api('media/'+$('media-page').value,{method:'PATCH',body:JSON.stringify(patch)});
  await loadMedia();
  if(!$('media-fields').disabled)$('media-status').textContent='Saved revision '+mediaVersions[0].revision;
 }catch(error){
  $('media-status').textContent=error.message;
  $('media-fields').disabled=false;
 }finally{
  $('media-page').disabled=$('media-reload').disabled=false;
 }
};

$('inventory-refresh').onclick=async()=>{
 const button=$('inventory-refresh'),status=$('inventory-status'),body=$('inventory-rows');
 button.disabled=true;
 body.replaceChildren();
 status.textContent='Reading current inventory...';
 try{
  const snapshot=await api('inventory');
  const labels={matched:'Matched',missing_item:'Missing SKU',no_levels:'No stock levels',over_reserved:'Over-reserved',unverified:'No draft count',mismatch:'Count differs'};
  for(const row of snapshot.rows){
   const tr=node('tr');
   for(const value of [row.sku,row.draft,row.locations,row.stocked,row.reserved,row.available,labels[row.status]])
    tr.append(node('td',value??'N/A'));
   body.append(tr);
  }
  status.textContent=snapshot.matched+' of '+snapshot.rows.length+' draft counts matched at '+new Date().toLocaleTimeString()+'.';
 }catch(error){status.textContent=error.message;}
 finally{button.disabled=false;}
};

function paymentConnection(row,enabled,managed){
 const form=node('form'), name=row.provider==='stripe'?'Stripe':'PayPal';
 form.append(node('h3',name),node('p',row.account_id
  ? row.account_id+' / ****'+row.suffix+' / Verified '+new Date(row.checked_at).toLocaleString()
  : 'Disconnected'));
 if(readOnly||!enabled)return form;
 const fields=row.provider==='paypal'?['clientId','secret']:['secret'];
 if(managed){
  if(row.provider==='stripe')fields.push('publicKey');
  fields.push('webhook');
 }
 for(const field of fields){
  const label=node('label',({clientId:'Sandbox client ID',publicKey:'Stripe test publishable key',
   webhook:row.provider==='stripe'?'Test webhook signing secret':'Sandbox webhook ID'})[field]||name+' sandbox secret');
  const input=node('input');
  input.type='password';input.autocomplete='off';input.name=field;input.required=true;
  label.append(input);form.append(label);
 }
 for(const action of row.account_id?['rotate','verify','disconnect']:['connect']){
  const button=node('button',action[0].toUpperCase()+action.slice(1));
  button.value=action;button.formNoValidate=['verify','disconnect'].includes(action);
  form.append(button);
 }
 form.onsubmit=async event=>{
  event.preventDefault();
  const action=event.submitter.value;
  if(action==='disconnect'&&!confirm('Remove the stored '+name+' credentials? This does not revoke them at the provider.'))return;
  const credentials=event.submitter.formNoValidate?{}:Object.fromEntries(new FormData(form));
  form.reset();
  for(const b of form.querySelectorAll('button'))b.disabled=true;
  $('payment-status').textContent='Updating '+name+'...';
  try{
   const result=await api('payments',{method:'POST',body:JSON.stringify({...credentials,provider:row.provider,revision:row.revision,action})});
   await loadPayments(name+' updated.'+(result.chargesEnabled===undefined?'':' Stripe charges enabled: '+result.chargesEnabled));
  }catch(error){await loadPayments(error.message);}
 };
 return form;
}
let gatewayRequest=0;
async function loadPayments(message=''){
 const request=++gatewayRequest;
 const status=$('payment-status');
 for(const id of ['connections','payment-history','gateway-nav','gateway-setup','gateway-options','gateway-versions','manual-settings'])$(id).replaceChildren();
 try{
  const data=await api('payments');
  if(request!==gatewayRequest)return;
  status.textContent=message||(!data.enabled?'Connection changes require PostgreSQL and a configured vault key.':'Sandbox only');
  renderGatewaySettings(data);
  if(data.settings&&!location.pathname.match(/\/(paypal|stripe)$/))await loadManualMethods();
  if(request!==gatewayRequest)return;
  $('payment-history').replaceChildren(...data.history.map(h=>node('p',new Date(h.created_at).toLocaleString()+' / '+h.actor+' / '+h.provider+' / '+h.action+' / revision '+h.revision)));
 }catch{status.textContent='Payment status unavailable.';}
}
$('payment-refresh').onclick=()=>loadPayments();
async function loadLedger(){
 const status=$('ledger-status'),rows=$('ledger-rows');
 rows.replaceChildren();
 $('ledger-refresh').disabled=true;
 const usd=cents=>cents.padStart(3,'0').replace(/(..)$/,'.$1');
 try{
  const data=await api('payments/ledger');
  if(!data){status.textContent='No sandbox ledger installed.';return;}
  status.textContent=data.orders+' orders / Net USD '+usd(data.net)+' / '+data.discrepancies+' discrepancies'+
   (data.flagged.length?' (first 20: '+data.flagged.join(', ')+')':'')+' / Latest 50 operations';
  for(const entry of data.recent){
   const row=node('tr');
   for(const value of [new Date(entry.created_at).toLocaleString(),entry.order_id,entry.operation,usd(entry.cents)])row.append(node('td',value));
   rows.append(row);
  }
 }catch{status.textContent='Sandbox ledger unavailable.';}
 finally{$('ledger-refresh').disabled=false;}
}
$('ledger-refresh').onclick=loadLedger;
let txPage=1,txFilters={},txSequence=0,txSnapshot;
const txRoot='/admin/payments/transactions',txAPI='payments/transactions/';
const txStatus=$('transactions-status'),txDetail=$('tx-detail');
async function loadTransactions(){
 const request=++txSequence;
 const body=$('transactions');
 $('tx-prev').disabled=true;$('tx-next').disabled=true;$('tx-export').hidden=true;
 body.replaceChildren();txStatus.textContent='Loading transactions...';
 try{
  const data=await api(txAPI+'search',{method:'POST',body:JSON.stringify({...txFilters,page:txPage})});
  if(request!==txSequence)return;
  if(!data){txStatus.textContent='No provider payment schema in this admin database.';return;}
  txStatus.textContent=data.count?data.count+' payments / Page '+txPage+' of '+Math.ceil(data.count/25):'No matching payments.';
  $('tx-prev').disabled=txPage===1;
  $('tx-next').disabled=txPage*25>=data.count;
  txSnapshot=data.snapshot;
  $('tx-export').hidden=!data.canExport||!data.rows.length;
  for(const item of data.rows){
   const row=node('tr'),cell=node('td'),a=node('a',item.id);
   a.href=txRoot+'/'+item.id;
   cell.append(a);
   row.append(node('td',new Date(item.updated_at).toLocaleString()),cell,node('td',item.provider),
    node('td',item.state),node('td',(item.amount/100).toFixed(2)));
   body.append(row);
  }
 }catch(error){if(request===txSequence)txStatus.textContent=error.message;}
}
let detailSequence=0;
async function showTransaction(verify=false){
 const request=++detailSequence;
 const id=location.pathname.startsWith(txRoot+'/')?location.pathname.slice(txRoot.length+1):'';
 txDetail.hidden=!id;
 txDetail.replaceChildren();
 if(!id)return;
 txDetail.append(node('p',verify?'Checking provider status...':'Loading payment...'));
 txDetail.scrollIntoView();
 try{
  const item=await api(txAPI+id+(verify?'/verify':''),verify?{method:'POST',body:'{}'}:{});
  if(request!==detailSequence)return;
  txDetail.replaceChildren(node('h3','Payment '+id),node('p',(item.provider||'Awaiting gateway selection')+' / USD '+(item.amount/100).toFixed(2)+' / '+item.state));
  const syncStatus=item.voided_at?'Cancellation synchronized':
   item.refunded_minor>item.native_refunded?'Refund awaiting Medusa verification':
   item.native_refunded?'Refund synchronized / '+item.native_refunded+' USD cents':
   item.synced_at?'Capture synchronized':
   item.command?'Check provider before retrying '+item.command+' with the same payment ID':
   item.authorized_at?'Authorized only. Verify capture or void before shipment.':'Awaiting verified native synchronization';
  txDetail.append(node('p',item.order_number?'Medusa order #'+item.order_number+' / '+syncStatus+' / Fulfillment tracked independently.':'No linked Medusa order. Fulfillment status unavailable.'));
  if(item.state==='authorized')txDetail.append(node('p',item.authorization_expires_at?
   'Capture deadline '+new Date(item.authorization_expires_at).toLocaleString():'Check the authorization deadline at the provider.'));
  if(item.state==='pending'&&Date.parse(item.expires_at)<=Date.now())
   txDetail.append(node('p','Checkout expired. Verify the provider before treating the attempt as abandoned.'));
  if(item.recovery_status)txDetail.append(node('p','Recovery / '+item.recovery_status.replaceAll('_',' ')));
  if(item.access_until)txDetail.append(node('p',(Date.parse(item.access_until)<=Date.now()?'Private link expired ':'Private link expires ')+new Date(item.access_until).toLocaleString()));
  for(const key of ['reference','capture','refund'])if(item[key])txDetail.append(node('p',key+' / '+item[key]));
  if(!readOnly){
   const panel=node('div');
   txDetail.append(panel);
   renderRefunds(panel,id);
  }
  if(item.canVerify)txDetail.append(actionButton('Verify provider status',()=>showTransaction(true)));
  if(item.provider)txDetail.append(node('h4','Sandbox webhooks'),node('p','Private storefront path /api/checkout/webhook?provider='+item.provider));
  for(const d of item.deliveries||[]){
   const line=node('div','Delivery '+d.id+' / '+d.status+' / attempts '+d.attempts,'event');
   if(d.status==='retry'||d.status==='processing')line.append(node('span',' / retry after '+new Date(d.retry_at).toLocaleString()));
   if(item.canVerify&&d.status!=='processed')line.append(actionButton('Replay verified delivery',async()=>{
    if(!confirm('Recheck the current sandbox provider status for this delivery?'))return;
    try{
     await api(txAPI+id+'/replay',{method:'POST',body:JSON.stringify({sequence:d.id})});
     await showTransaction();
    }catch{line.append(node('span',' Replay unavailable. Refresh and check the provider connection.'));}
   }));
   txDetail.append(line);
  }
  if(verify){txDetail.append(node('p','Provider checked.'));await loadTransactions();}
  if(request!==detailSequence)return;
  txDetail.append(node('h4','Payment events'));
  for(const entry of item.history)txDetail.append(node('div',new Date(entry.created_at).toLocaleString()+' / '+entry.kind,'event'));
  if(item.operations.length)txDetail.append(node('h4','Recent operator checks'));
  for(const log of item.operations)txDetail.append(node('div',new Date(log.created_at).toLocaleString()+' / '+log.actor+' / '+log.outcome,'event'));
 }catch(error){if(request===detailSequence)txDetail.replaceChildren(node('p',error.message));}
 if(request===detailSequence)txDetail.append(actionButton('Back to transactions',()=>go(txRoot)));
}
$('transaction-search').onsubmit=e=>{
 e.preventDefault();txFilters=Object.fromEntries(new FormData(e.target));txPage=1;
 go(txRoot);
};
$('tx-prev').onclick=()=>{txPage--;loadTransactions();};
$('tx-next').onclick=()=>{txPage++;loadTransactions();};
$('tx-export').onclick=async()=>{
 if(!confirm('Download the current page of up to 25 sandbox transactions?'))return;
 try{
  const r=await fetch('/api/admin/'+txAPI+'export',{method:'POST',headers:{...paymentProof(),Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({...txFilters,page:txPage,snapshot:txSnapshot})});
  if(!r.ok)throw Error('Export unavailable');
  const link=node('a');link.href=URL.createObjectURL(await r.blob());link.download='sandbox-payments.csv';link.click();
  setTimeout(()=>URL.revokeObjectURL(link.href),1000);
 }catch{txStatus.textContent='Export unavailable. Refresh the page to confirm the latest transactions.';}
};


const quick=$('quick-find'),results=$('quick-results');
$('disconnect').onclick=()=>location.replace('/admin');
addEventListener('keydown',event=>{
 if($('workspace').hidden)return;
 if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='k'){
  event.preventDefault();quick.focus();quick.select();
 }
 if(event.key==='Escape'&&document.activeElement===quick){quick.value='';results.replaceChildren();}
});
quick.oninput=async()=>{
 const query=quick.value.trim().toLowerCase();
 results.replaceChildren();
 if(!query)return;
 for(const link of document.querySelectorAll('#sidebar nav a:not([hidden])')){
  if(!link.textContent.toLowerCase().includes(query))continue;
  const button=node('button',link.textContent);
  button.onclick=()=>{clearSearch();link.click();};
  results.append(button);
 }
 if(!rows.length){
  try{await loadCatalog();}catch{
   if(!results.childElementCount&&quick.value.trim().toLowerCase()===query)results.textContent='SKU search unavailable.';
   return;
  }
  if(quick.value.trim().toLowerCase()!==query)return;
 }
 for(const row of rows.filter(v=>v.sku.toLowerCase().includes(query)).slice(0,10)){
  const button=node('button',row.sku);
  button.onclick=()=>go('/admin/variants/edit?sku='+encodeURIComponent(row.sku));
  results.append(button);
 }
 if(!results.childElementCount)results.textContent='No matching sections or SKUs.';
};

const paymentRoot='/admin/settings/payments';
const gatewayNames={stripe:'Stripe',paypal:'PayPal'};
function actionButton(label,handler){
 const button=node('button',label);
 button.type='button';button.onclick=handler;
 return button;
}
function renderGatewaySettings({settings,providers,enabled}){
 const path=location.pathname;
 const selected=path.startsWith(paymentRoot+'/')?path.split('/').pop():null;
 for(const provider of ['',...Object.keys(gatewayNames)]){
  const a=node('a',provider?gatewayNames[provider]+' setup':'Installed gateways');
  a.href=paymentRoot+(provider?'/'+provider:'');
  if((selected||'')===provider)a.setAttribute('aria-current','page');
  $('gateway-nav').append(a);
 }
 const setup=$('gateway-setup'),options=$('gateway-options');
 if(!settings)setup.append(node('p','Checkout uses server environment settings. Connection changes here only affect the admin vault.'));
 if(!providers.length)return;
 const visible=providers.filter(r=>!selected||r.provider===selected);
 if(selected){
  const steps=node('ol'),ready=settings?.ready.includes(selected);
  const isOn=settings?.configuration.find(r=>r.provider===selected)?.enabled;
  const guide=selected==='stripe'?'Use test keys and the signing secret from the same Stripe sandbox.':'Use the sandbox app ID pair and webhook ID. App access does not prove merchant ownership.';
  setup.append(node('h3',gatewayNames[selected]+' configuration'),node('p',guide));
  for(const text of [visible[0]?.account_id?'Connection recorded. Verify again after any account changes.':'Enter sandbox credentials and connect.',
    ready?'Checkout credentials stored. Test callback delivery separately.':'Supply the complete credential set on connect or rotation.',
    isOn?'Enabled for eligible sandbox quotes.':'Review presentation, enable and save when ready.'])steps.append(node('li',text));
  if(settings)setup.append(steps,node('p','Webhook path /api/checkout/webhook?provider='+selected));
 }
 $('connections').replaceChildren(...visible.map(row=>paymentConnection(row,enabled,!!settings)));
 if(!settings)return;
 const {revision,configuration,ready}=settings;
 const editable=enabled&&!readOnly;
 async function save(input){
  try{
   await api('payments/settings',{method:'POST',body:JSON.stringify({revision,...input})});
   await loadPayments('Sandbox configuration saved.');
  }catch(error){await loadPayments(error.message);}
 }
 options.append(node('h3','Sandbox checkout / Revision '+revision));
 for(const item of configuration){
  if(selected&&selected!==item.provider)continue;
  const p=item.provider,group=node('fieldset'),legend=node('legend',gatewayNames[p]);
  group.disabled=!editable;
  group.append(legend,node('p',settings.capabilities[p].join(' / ')));
  const controls=node('div',undefined,'fields');
  for(const [key,title] of [['enabled','Offer at checkout'],['title','Customer title'],['description','Customer description'],['express','Show Express Checkout element']]){
   if(key==='express'&&p!=='stripe')continue;
   const label=node('label',title),input=node('input');
   input.name=p+'-'+key;
   if(typeof item[key]==='boolean'){
    input.type='checkbox';input.checked=item[key];
    input.disabled=key==='enabled'&&!ready.includes(p);
    input.onchange=()=>{item[key]=input.checked;};
   }else{
    input.maxLength=key==='title'?60:240;input.value=item[key];
    input.oninput=()=>{item[key]=input.value;};
   }
   label.append(input);controls.append(label);
  }
  group.append(controls);
  if(!ready.includes(p))group.append(node('p','Unavailable until the required sandbox credentials and account capability checks are complete.'));
  options.append(group);
 }
 if(editable){
  if(!selected)options.append(actionButton('Show '+gatewayNames[configuration[1].provider]+' first',()=>save({configuration:[...configuration].reverse()})));
  options.append(actionButton('Save checkout settings',()=>save({configuration})));
 }
 const versions=$('gateway-versions');
 versions.append(node('h3','Configuration history'));
 for(const entry of settings.history){
  const line=node('div','Revision '+entry.revision+' / '+entry.action+' / '+new Date(entry.created_at).toLocaleString(),'event');
  const summary=entry.configuration.map(item=>item.title+' ('+(item.enabled?'enabled':'disabled')+')').join(' then ');
  line.append(node('p',summary));
  if(editable&&entry.revision!==revision&&entry.configuration.every(old=>configuration.some(now=>now.provider===old.provider&&now.credential===old.credential))){
   line.append(actionButton('Restore revision '+entry.revision,()=>{
    if(confirm('Restore checkout order, availability and display settings? '+summary))save({restore:entry.revision});
   }));
  }
  versions.append(line);
 }
}


async function loadManualMethods(message=''){
 const target=$('manual-settings');
 target.replaceChildren(node('h3','Manual payment methods'),node('p','For existing pending Medusa orders only. Customer choices never mark an order paid. Use synthetic instructions only.'));
 const status=node('p',message);status.setAttribute('role','status');target.append(status);
 try{
  const {revision,methods,choices,history}=await api('payments/manual');
  const labels={bank:'Bank transfer',cod:'Cash on delivery',check:'Check'};
  const form=node('form');
  const inputFields=node('fieldset');inputFields.disabled=readOnly;
  form.append(inputFields);
  for(const entry of methods){
   const details=node('details');
   details.append(node('summary',labels[entry.id]+' / '+(entry.enabled?'Enabled':'Disabled')));
   const fields=node('div',undefined,'fields');
   for(const [key,labelText] of [['enabled','Offer on unpaid orders'],['title','Title'],['icon','Icon'],['description','Description'],['instructions','Instructions after selection']]){
    const label=node('label',labelText);
    const input=node(key==='instructions'?'textarea':key==='icon'?'select':'input');
    input.name=entry.id+'-'+key;
    if(key==='icon')for(const [id,text] of Object.entries({...labels,none:'None'}))input.add(new Option(text,id));
    if(key==='enabled'){input.type='checkbox';input.checked=entry[key];}
    else{input.value=entry[key];input.maxLength=key==='title'?60:key==='description'?200:500;}
    input.oninput=()=>{entry[key]=key==='enabled'?input.checked:input.value;};
    label.append(input);fields.append(label);
   }
   details.append(fields);inputFields.append(details);
  }
  async function submit(input){
   inputFields.disabled=true;
   try{
    await api('payments/manual',{method:'POST',body:JSON.stringify({revision,...input})});
    await loadManualMethods('Manual payment settings saved.');
   }catch(error){status.textContent=error.message;inputFields.disabled=readOnly;}
  }
  if(!readOnly)inputFields.append(node('button','Save manual methods'));
  form.onsubmit=e=>{e.preventDefault();submit({methods});};
  target.append(form);
  const changes=node('details');
  changes.append(node('summary','Manual settings history'));
  for(const version of history){
   const item=node('p','Revision '+version.revision+' / '+new Date(version.created_at).toLocaleString()+' / Enabled: '+(version.methods.filter(m=>m.enabled).map(m=>m.title).join(', ')||'none'));
   if(!readOnly&&version.revision!==revision)item.append(actionButton('Restore '+version.revision,()=>{
    if(confirm('Restore the earlier method instructions and availability for future selections?'))submit({restore:version.revision});
   }));
   changes.append(item);
  }
  target.append(changes,node('h4','Recent manual selections'));
  if(!choices.length)target.append(node('p','No manual selections recorded.'));
  for(const row of choices)target.append(node('div','Order #'+row.order_number+' / '+labels[row.method]+' / revision '+row.revision+' / '+new Date(row.created_at).toLocaleString(),'event'));
 }catch{status.textContent='Manual methods unavailable.';}
}

function refundId(){
 const bytes=crypto.getRandomValues(new Uint8Array(16));
 bytes[6]=(bytes[6]&15)|64;bytes[8]=(bytes[8]&63)|128;
 const digits=Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
 return [digits.slice(0,8),digits.slice(8,12),digits.slice(12,16),digits.slice(16,20),digits.slice(20)].join('-');
}
async function renderRefunds(panel,id){
 const endpoint='payments/refunds/'+id;
 let data;
 try{data=await api(endpoint);}catch{panel.textContent='Refund information unavailable.';return;}
 if(!data)return;
 const hold=data.requests.find(r=>r.id===data.hold);
 panel.append(node('h4','Original-method sandbox refunds'));
 for(const note of data.credits||[])panel.append(node('p','Sandbox credit note '+note.id+' / USD '+(note.amount/100).toFixed(2)));
 for(const row of data.requests)panel.append(node('p',(row.line_id?row.line_id+' / ':'')+row.status+' / USD '+(row.amount/100).toFixed(2)+' / '+row.reason+' / '+row.requester+(row.reviewer?' / '+row.reviewer:'')));
 if(!hold&&!data.remaining)return;
 const form=node('form'),amount=node('input'),reason=node('select'),credential=node('input'),status=node('p');
 const requestId=hold?.id||refundId();
 const line=node('select');line.add(new Option('Custom amount',''));
 for(const item of data.lines||[])line.add(new Option(item.id+' / USD '+(item.amount/100).toFixed(2),item.id));
 function field(title,input){
  const label=node('label',title);
  label.append(input);form.append(label);
 }
 if(!hold){
  amount.type='number';amount.min='0.01';amount.step='0.01';amount.max=amount.value=(data.remaining/100).toFixed(2);amount.required=true;
  if(line.options.length>1)field('Order line',line);
  field('Refund amount (USD)',amount);
  for(const value of data.reasons)reason.add(new Option(value.replaceAll('_',' '),value));
  field('Reason',reason);
 }
 credential.type='password';credential.autocomplete='off';credential.required=true;
 field(hold?'Reviewer credential':'Requester credential',credential);
 form.append(node('p','Refunds never restock items. A second staff member must approve.'));
 const actions=hold?(hold.status==='requested'?['approve','reject']:['retry']):['request'];
 for(const action of actions){
  const button=node('button',({request:'Request refund',approve:'Approve and submit refund',reject:'Reject request',retry:'Retry or check reserved refund'})[action]);
  button.value=action;form.append(button);
 }
 status.setAttribute('role','status');
 form.append(status);panel.append(form);
 form.onsubmit=async e=>{
  e.preventDefault();
  const action=e.submitter.value,cents=hold?.amount??Math.round(Number(amount.value)*100);
  if(!confirm(action+' / USD '+(cents/100).toFixed(2)+' / test refund to original payment method?'))return;
  const token=credential.value;credential.value='';
  for(const control of form.elements)control.disabled=true;
  try{
   await api(endpoint,{method:'POST',body:JSON.stringify({requestId,action,amount:cents,lineId:line.value||null,reason:reason.value,token})});
   if(panel.isConnected){await showTransaction();await loadTransactions();}
  }catch(error){
   status.textContent=error.message;
   form.append(actionButton('Refresh refund status',()=>showTransaction()));
  }
 };
}

function clearSearch(){quick.value='';results.replaceChildren();}
document.addEventListener('click',event=>{
 if(!event.target.closest('.search-tool'))clearSearch();
 if(!event.target.closest('#menu,aside')||event.target.closest('aside a'))closeMenu();
});
$('token').addEventListener('keydown',event=>{
 if(event.key==='Enter'&&!event.isComposing)$('connect').click();
});
const menu=$('menu');
function closeMenu(){menu.setAttribute('aria-expanded','false');}
menu.onclick=()=>menu.setAttribute('aria-expanded',String(menu.getAttribute('aria-expanded')!=='true'));
addEventListener('keydown',event=>{
 if(event.key!=='Escape')return;
 clearSearch();
 if(menu.getAttribute('aria-expanded')==='true'){closeMenu();menu.focus();}
});
// Keep a single screen in the workspace. Detached forms keep their controls
// and listeners, while the session token stays in this document's memory.
const pages=new Map(Array.from(screens.children,page=>[page.id,page]));
// Move the live controls rather than cloning forms or copying credentials.
const actionBars=new Map(Array.from(pages,([key,page])=>[key,page.querySelector(':scope > .page-actions')]));
function mountScreen(key,denied){
 const page=pages.get(key),actions=actionBars.get(key);
 const staff=$('staff-field'),slot=denied?null:page.querySelector('[data-staff]');
 staff.hidden=!slot&&key!=='catalog';
 (slot||$('staff-home')).append(staff);
 $('screen-actions').replaceChildren(...(actions&&!denied?[actions]:[]));
 $('page-slot').replaceChildren(denied?node('p',denied):page);
}
const links=Array.from($('sidebar').querySelectorAll('a'));
const titles={
 overview:['Store','overview','Review your catalog, content and store connections.'],
 products:['','Products','Manage your catalog, pricing and draft products.'],
 orders:['Orders &','fulfillment'],customers:['','Customers'],
 payments:['Sandbox','payments','Manage test connections and review payment activity.'],
 media:['Product','media','Manage schematic views and accessible image descriptions.'],editorial:['SEO','editorial','Edit private drafts and review how they could appear in search.'],
 discoverability:['SEO &','discoverability','Review search visibility and open a product to resolve issues.'],
 'seo-readiness':['SEO','readiness'],catalog:['Product','variants','Choose a SKU to view its pricing, stock and product identifiers.'],
 editor:['Variant','editor'],inventory:['Stock','reconciliation'],
 margin:['Contribution','margin'],audit:['Change','history','Review recent edits to local drafts.']
};
let products,customers,current,position=0,screenRequest=0,unsaved=false;
for(const form of [edit,seoForm,$('media-form')])form.addEventListener('input',()=>{unsaved=true;});
addEventListener('beforeunload',event=>{
 if(unsaved){event.preventDefault();event.returnValue=true;}
});
function normalizeAddress(index){
 const legacy=links.find(a=>adminRoute(a.pathname)===location.hash.slice(1));
 const state={position:index};
 if(!legacy&&history.state?.returnTo)state.returnTo=history.state.returnTo;
 history.replaceState(state,'',legacy?.pathname||location.pathname+location.search);
}
function initializeScreens(){
 $('admin-screens').remove();
 position=history.state?.position??0;
 normalizeAddress(position);
 history.scrollRestoration='manual';
 document.addEventListener('click',event=>{
  const link=event.target.closest('a[href]');
  if(!link||event.defaultPrevented||event.button!==0||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey||
    link.target||link.hasAttribute('download')||link.origin!==location.origin||!adminRoute(link.pathname))return;
  event.preventDefault();
  go(link.pathname+link.search);
 });
 addEventListener('popstate',event=>{
  // An old bookmark such as /admin/products#orders can also be
  // entered while the workspace is already open, without a new document.
  const next=event.state?.position??position+1;
  if(!event.state)normalizeAddress(next);
  if(next===position)return;
  if(!canLeave()){
   history.go(position-next);
   return;
  }
  position=next;
  showScreen();
 });
 showScreen();
}
function canLeave(){
 if(unsaved&&!confirm('Discard unsaved draft changes?'))return false;
 if(current==='customers'&&customers&&!customers.canLeave())return false;
 if(!products.leave())return false;
 unsaved=false;
 if(current==='customers'&&customers)customers.show('');
 return true;
}
function go(url){
 const target=new URL(url,location.origin);
 if(target.origin!==location.origin||!adminRoute(target.pathname))return false;
 const next=target.pathname+target.search;
 const previous=location.pathname+location.search;
 if(!canLeave())return false;
 if(next!==previous){
  const state={position:++position};
  if(adminRoute(target.pathname)==='product-editor')state.returnTo=previous;
  history.pushState(state,'',next);
 }
 return showScreen();
}
function showPayments(path){
 const key=path.startsWith(txRoot)?'transactions':path.endsWith('/ledger')?'ledger':'settings';
 for(const part of ['settings','transactions','ledger'])$('payment-'+part).hidden=part!==key;
 for(const link of $('payment-pages').children){
  if(link.pathname===(key==='settings'?'/admin/payments':'/admin/payments/'+key))link.setAttribute('aria-current','page');
  else link.removeAttribute('aria-current');
 }
 if(key==='transactions')return Promise.all([loadTransactions(),showTransaction()]);
 if(key==='ledger')return loadLedger();
 return loadPayments();
}
async function showScreen(){
 const request=++screenRequest,path=location.pathname;
 gatewayRequest++;detailSequence++;
 current=adminRoute(path);
 const editing=current==='product-editor';
 const active=editing?'products':current;
 const [label,accent,description]=editing?
   [path.endsWith('/new')?'New':path.endsWith('/duplicate')?'Duplicate':'Edit','product']:titles[current];
 const title=$('screen-title');
 title.replaceChildren(label?label+' ':'',node('span',accent));
 $('screen-description').textContent=description||'';
 document.title=title.textContent+' · rogercms';
 for(const a of links){
  if(adminRoute(a.pathname)===active)a.setAttribute('aria-current','page');
  else a.removeAttribute('aria-current');
 }
 clearSearch();closeMenu();
 $('screen-error').textContent='';
 const denied=current==='customers'&&!customers?'Customer access unavailable.':
  readOnly&&editing&&!path.endsWith('/edit')?'An editor session is required to create products.':'';
 mountScreen(current,denied);
 title.focus({preventScroll:true});
 scrollTo(0,0);
 if(denied)return;
 try{
  switch(current){
   case 'overview':return await Promise.all([loadWorkspace(),loadCatalog()]);
   case 'products':return await products.show();
   case 'product-editor':return await products.showEditor();
   case 'discoverability':return await products.showSeo();
   case 'customers':return await customers.show(path);
   case 'orders':return await loadOrders();
   case 'payments':return await showPayments(path);
   case 'catalog':return await loadCatalog();
   case 'editor':{
    const sku=new URLSearchParams(location.search).get('sku');
    edit.reset();selected=null;
    edit.querySelector('fieldset').disabled=true;
    $('editstatus').textContent='';
    $('selection').textContent=sku?'Loading variant…':'Select a variant from the catalog.';
    if(!sku)return;
    await loadCatalog();
    if(request!==screenRequest)return;
    const row=rows.find(v=>v.sku===sku);
    if(row)select(row);
    else $('selection').textContent='Variant unavailable. Choose another SKU.';
    return;
   }
   case 'media':return await loadMediaPages();
   case 'editorial':return await loadEditorial();
   case 'seo-readiness':return await $('seo-refresh').onclick();
   case 'inventory':return await $('inventory-refresh').onclick();
   case 'audit':return await loadAudit();
  }
 }catch{
  if(request===screenRequest)$('screen-error').textContent='Could not load this page. Select it again to retry.';
  return false;
 }
}

// Thin, locally drawn ribbons keep the private staff UI free of external assets.
for(const [index,container] of [...document.querySelectorAll('.art')].entries()){
 const svg=(tag,attributes)=>{
  const el=document.createElementNS('http://www.w3.org/2000/svg',tag);
  for(const [name,value] of Object.entries(attributes))el.setAttribute(name,value);
  return el;
 };
 const drawing=svg('svg',{viewBox:'0 0 580 300',fill:'none',preserveAspectRatio:'none'});
 const gradient=svg('linearGradient',{id:'wave-'+index});
 for(const [offset,color] of [[0,'#7532ea'],[.34,'#cf11ef'],[.61,'#ff2162'],[1,'#ff9812']])
  gradient.append(svg('stop',{offset,'stop-color':color}));
 drawing.append(gradient);
 for(let i=0;i<46;i++){
  const t=i/45;
  const d='M0 '+(177+84*t)+' C154 '+(32-124*t)+' 202 '+(324+46*t)+' 348 '+(142+100*t)+
    ' S510 '+(62-132*t)+' 590 '+(104+30*t);
  drawing.append(svg('path',{d,stroke:'url(#wave-'+index+')','stroke-width':1.45}));
 }
 container.append(drawing);
}

// Reuse the short-lived HttpOnly server session after the login gate.
if(location.pathname!=='/admin/login')queueMicrotask(()=>$('connect').click());
