import {catalog} from './commerce.mjs';
const expected=new Set(catalog.map(x=>x.sku));
const integer=(v,min,max)=>Number.isSafeInteger(v)&&v>=min&&v<=max;
function index(rows,label){
 if(!Array.isArray(rows)||rows.length!==expected.size)throw Error('Incomplete '+label);
 const map=new Map();
 for(const row of rows){if(!row||!expected.has(row.sku)||map.has(row.sku))throw Error('Invalid '+label+' SKU');map.set(row.sku,row);}
 return map;
}
// Pure dry-run: no external calls or writes. Null is unknown, not zero.
export function planMedusaSync(source,target,{locationId=null}={}){
 const drafts=index(source,'source'),live=index(target,'target');
 if(locationId!==null&&(typeof locationId!=='string'||!/^sloc_[a-zA-Z0-9]+$/.test(locationId)))throw Error('Invalid stock location');
 const prices=[],inventory=[],blocked=[];
 for(const sku of expected){
  const s=drafts.get(sku),t=live.get(sku);
  if(!integer(s.revision,0,Number.MAX_SAFE_INTEGER)||t.status!=='draft'||t.manage_inventory!==true||t.allow_backorder!==false)throw Error('Unsafe catalog state');
  if(![null,undefined].includes(s.retail_price_cents)&&!integer(s.retail_price_cents,1,1000000000))throw Error('Invalid price');
  if(![null,undefined].includes(s.stock_quantity)&&!integer(s.stock_quantity,0,1000000))throw Error('Invalid stock');
  if(t.price_cents!==null&&!integer(t.price_cents,0,1000000000))throw Error('Invalid target price');
  if(t.stock_quantity!==null&&!integer(t.stock_quantity,0,1000000))throw Error('Invalid target stock');
  const sourced=typeof s.source_note==='string'&&s.source_note.trim().length>0;
  const base={sku,source_revision:s.revision};
  if(!sourced||s.retail_price_cents==null)blocked.push({...base,field:'price',reason:'source_required'});
  else if(s.retail_price_cents!==t.price_cents)prices.push({...base,expected_cents:t.price_cents,price_cents:s.retail_price_cents,amount:s.retail_price_cents/100,currency_code:'usd'});
  if(!sourced||s.stock_quantity==null)blocked.push({...base,field:'stock',reason:'source_required'});
  else if(!locationId)blocked.push({...base,field:'stock',reason:'location_required'});
  else if(s.stock_quantity!==t.stock_quantity)inventory.push({...base,location_id:locationId,expected_quantity:t.stock_quantity,stocked_quantity:s.stock_quantity});
 }
 return {mode:'dry_run',checkout_available:false,prices,inventory,blocked};
}
