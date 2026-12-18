export function setupOperations({node,$,token}){
 const panel=$('payment-operations');
 panel.hidden=false;
 const controls=node('div',undefined,'controls'),actions=node('div',undefined,'controls');
 const output=node('div'),notice=node('p');
 notice.setAttribute('role','status');
 const field=(parent,title,type='text')=>{
  const label=node('label',title),input=node('input');
  input.type=type;input.autocomplete='off';
  label.append(input);parent.append(label);
  return input;
 };
 const staff=field(controls,'Staff credential','password'),proof=field(controls,'Step-up credential','password');
 staff.id='payment-staff';proof.id='payment-proof';
 const button=(parent,title,handler)=>{
  const b=node('button',title);
  b.type='button';b.onclick=handler;parent.append(b);
 };
 const request=async data=>{
  const headers={Authorization:'Bearer '+token,'Content-Type':'application/json',
   'X-Payment-Staff':staff.value.trim(),'X-Payment-Proof':proof.value.trim()};
  proof.value='';
  const response=await fetch('/api/admin/payments/operations',{method:'POST',headers,body:JSON.stringify(data)});
  if(!response.ok)throw Error();
  return response.json();
 };
 const display=(rows)=>{
  output.replaceChildren();
  if(!rows.length){output.append(node('p','No matching records.'));return;}
  const table=node('table'),head=node('tr'),wrapper=node('div');
  wrapper.className='payment-scroll';wrapper.tabIndex=0;
  for(const key of Object.keys(rows[0]))head.append(node('th',key.replaceAll('_',' ')));
  table.append(head);
  for(const record of rows){
   const tr=node('tr');
   for(const value of Object.values(record))tr.append(node('td',String(value??'Unknown')));
   table.append(tr);
  }
  wrapper.append(table);output.append(wrapper);
 };
 let busy=false;
 async function run(data,view){
  if(busy)return;
  busy=true;notice.textContent='Checking records...';output.replaceChildren();
  try{
   const result=await request(data);
   if(view)view(result);
   else display(result.rows);
   notice.textContent='Operation completed.';
  }catch{notice.textContent='Operation unavailable. Check credentials, permissions and provider state. Refresh before retrying.';}
  finally{busy=false;}
 }
 const list=()=>run({action:'cases'},({rows})=>{
  if(!rows.length)display(rows);
  for(const d of rows){
   const section=node('article');
   section.append(node('h4',d.provider+' / '+d.reference+' / '+d.state),
    node('p',d.reason+' / '+d.amount+' '+d.currency.toUpperCase()+' minor units / order '+(d.order_number??'unlinked')),
    node('p','Evidence deadline '+(d.deadline??'unknown')+' / '+(d.alert??d.submission??'No submission recorded')));
   const change=(action,values={})=>run({action,id:d.id,revision:d.revision,...values},()=>output.append(node('p','Refresh disputes to see updated evidence status.')));
   button(section,'Refresh case',()=>run({action:'refresh',reference:d.reference,provider:d.provider},()=>output.append(node('p','Provider case refreshed. Open disputes to review.'))));
   if(d.state==='response'&&d.provider==='stripe'&&d.submission!=='confirmed'){
    if(d.submission!=='sending'){
     const receipt=field(section,'Stripe evidence file ID');
     button(section,'Prepare receipt',()=>change('attach',{receipt:receipt.value.trim()}));
    }
    if(d.submission)button(section,'Submit receipt',()=>{
     if(confirm('Submit this receipt to the Stripe test dispute?'))change('submit',{confirm:true});
    });
   }else if(d.provider==='paypal')section.append(node('p','Submit evidence in the PayPal sandbox resolution center, then refresh the case.'));
   output.append(section);
  }
 });
 button(actions,'Disputes',list);
 const provider=node('select');
 for(const name of ['stripe','paypal'])provider.add(new Option(name,name));
 provider.setAttribute('aria-label','Dispute provider');actions.append(provider);
 const reference=field(actions,'Sandbox dispute ID');
 button(actions,'Import dispute',()=>run({action:'refresh',provider:provider.value,reference:reference.value.trim()},()=>output.append(node('p','Open disputes to view the verified record.'))));
 const finance=node('div',undefined,'controls');
 button(finance,'Payouts',()=>run({action:'payouts'}));
 button(finance,'Reconciliation',()=>run({action:'exceptions'}));
 const payout=field(finance,'Stripe automatic payout ID');
 button(finance,'Read payout',()=>run({action:'payout',reference:payout.value.trim()}));
 const statement=field(finance,'PayPal statement JSON (minor units)');
 button(finance,'Import statement',()=>{
  try{run({action:'statement',statement:JSON.parse(statement.value)});statement.value='';}
  catch{notice.textContent='Invalid JSON. Use the documented statement fields only.';}
 });
 const ledger=field(finance,'Internal payout ID');
 button(finance,'Export ledger CSV',()=>{
  if(!confirm('Download this payout ledger?'))return;
  run({action:'ledger',id:ledger.value.trim()},result=>{
   const a=node('a');a.href=URL.createObjectURL(new Blob([result.csv],{type:'text/csv'}));
   a.download='sandbox-ledger.csv';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
  });
 });
 button(actions,'Health',()=>run({action:'health'}));
 for(const name of ['stripe','paypal'])button(actions,'Check '+name,()=>run({action:'probe',provider:name}));
 const inbox=({rows})=>{
  if(!rows.length)output.append(node('p','No pending payment notices.'));
  for(const n of rows){
   const entry=node('article');
   entry.append(node('p',n.message+' / '+(n.order_number?'Order #'+n.order_number:n.payment)));
   const link=node('a','Open payment');link.href='/admin/payments/transactions/'+n.payment;
   entry.append(link);
   button(entry,'Acknowledge',()=>run({action:'acknowledge',notice:n.notice},inbox));
   output.append(entry);
  }
 };
 button(actions,'Payment notices',()=>run({action:'notices'},inbox));
 button(actions,'Staff audit',()=>run({action:'audit'}));
 button(actions,'Apply retention',()=>{
  if(confirm('Remove probes older than 90 days, closed evidence references after 30 days and expired link digests?'))run({action:'retain'});
 });
 button(controls,'Clear credentials',()=>{staff.value='';proof.value='';output.replaceChildren();});
 const reports=node('div',undefined,'controls');
 const select=(title,options)=>{
  const label=node('label',title),control=node('select');
  for(const value of options)control.add(new Option(value||'All',value));
  label.append(control);reports.append(label);return control;
 };
 const days=select('Last days',['30','1','7','90']),gateway=select('Gateway',['','stripe','paypal']);
 const state=select('Current state',['','pending','authorized','paid','canceled','refunding','refunded']);
 button(reports,'Payment report',()=>run({action:'report',days:Number(days.value),provider:gateway.value,state:state.value},({rows})=>{
  display(rows);
  output.prepend(node('p','UTC start date. Amounts in minor units. Captured % counts captures including refunds divided by started attempts. Declines can later recover. See payouts for recorded fees and net.'));
 }));
 const manual=node('div',undefined,'controls');
 button(manual,'Manual receipts',()=>run({action:'receipts'}));
 const order=field(manual,'Order number','number'),amount=field(manual,'USD cents','number');
 const evidence=field(manual,'Synthetic test_ reference','password'),receipt=field(manual,'Receipt ID for review');
 const processReceipt=action=>{
  const reference=evidence.value.trim();evidence.value='';
  const confirmReceipt=action==='approveReceipt'&&confirm('Independently verified this receipt, amount and order?');
  if(action==='approveReceipt'&&!confirmReceipt)return;
  run({action,reference,amount:Number(amount.value),order:Number(order.value),id:receipt.value.trim(),confirm:confirmReceipt});
 };
 for(const [action,label] of [['receipt','Record receipt'],['approveReceipt','Confirm receipt'],['rejectReceipt','Reject receipt']])
  button(manual,label,()=>processReceipt(action));
 panel.append(controls,actions,finance,reports,manual,notice,output);
}
