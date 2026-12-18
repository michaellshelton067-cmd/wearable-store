import {nativeContext} from './product-pricing.mjs';

export function stockProjection(row,data){
  if(data.id!==row.id||!Array.isArray(data.levels)||!Array.isArray(data.variants)||
    (row.fields.variants?.length??0)!==data.variants.length)throw Error('Unverified stock mapping');
  return (row.fields.variants||[]).map(({id})=>{
    const matches=data.variants.filter(v=>v.id===id);
    if(matches.length!==1)throw Error('Unverified variant');
    const v=matches[0],items=v.inventory_items;
    const result={id,sku:v.sku,backorder:v.allow_backorder,locations:[],available:null};
    if(!v.manage_inventory||!Array.isArray(items)||items.length!==1)return result;
    const item=items[0];
    if(!item.inventory_item_id||Number(item.required_quantity)!==1)return result;
    const seen=new Set();
    for(const level of data.levels.filter(l=>l.inventory_item_id===item.inventory_item_id)){
      const {location_id:location,updated_at:updated,stocked_quantity:stocked,reserved_quantity:reserved}=level;
      if(!location||seen.has(location)||!Number.isSafeInteger(stocked)||!Number.isSafeInteger(reserved)||
         stocked<0||reserved<0)throw Error('Invalid inventory observation');
      seen.add(location);
      result.locations.push({location,updated,stocked,reserved,available:stocked-reserved});
    }
    if(result.locations.length&&result.locations.every(l=>l.available>=0)){
      const total=result.locations.reduce((sum,l)=>sum+l.available,0);
      if(Number.isSafeInteger(total))result.available=total;
    }
    return result;
  });
}

export async function observeStock(pool,row){
  const items=stockProjection(row,await nativeContext(row,'stock'));
  await pool.query(`INSERT INTO wearable_draft.stock_observation(product_id,snapshot)
    SELECT $1,$2 WHERE (SELECT snapshot FROM wearable_draft.stock_observation WHERE product_id=$1
    ORDER BY seq DESC LIMIT 1) IS DISTINCT FROM $2::jsonb`,[row.id,JSON.stringify(items)]);
  const {rows:history}=await pool.query(`SELECT observed_at,snapshot FROM wearable_draft.stock_observation
    WHERE product_id=$1 ORDER BY seq DESC LIMIT 10`,[row.id]);
  return {items,history};
}
