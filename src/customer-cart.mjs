import {createHash} from 'node:crypto';

export class CartConflict extends Error {}
const signature=items=>createHash('sha256').update(JSON.stringify(
  items.map(i=>[i.variantId,i.quantity,i.unitAmount]).sort(([a],[b])=>a.localeCompare(b))
)).digest('hex');

// Direct PostgreSQL sessions only. Keep the write intent committed across a lost HTTP response.
// The lock spans several short statements, without holding an open database transaction over HTTP.
async function locked(pool,customerId,fn){
  const client=await pool.connect();
  const key=['sandbox-cart:'+customerId];
  let acquired=false,discard=false;
  try{
    acquired=(await client.query('SELECT pg_try_advisory_lock(hashtextextended($1,0)) AS ok',key)).rows[0].ok;
    if(!acquired)throw new CartConflict('Cart busy');
    return await fn(client);
  }finally{
    if(acquired){
      try{discard=!(await client.query('SELECT pg_advisory_unlock(hashtextextended($1,0)) AS ok',key)).rows[0].ok;}
      catch{discard=true;}
    }
    client.release(discard);
  }
}

async function summary(session,native,cart,revision){
  const items=[];
  let subtotal=0;
  for(const {variantId,quantity,unitAmount} of cart.items){
    let offer;
    try{offer=await native.offer(session,variantId);}catch{ /* Removal remains available. */ }
    const valid=offer?.amount===unitAmount&&offer.available>=quantity;
    const amount=unitAmount*quantity;
    if(!Number.isSafeInteger(amount)||!Number.isSafeInteger(subtotal+amount))throw Error('Invalid subtotal');
    if(valid)subtotal+=amount;
    items.push({variantId,quantity,name:offer?.name||'Unavailable item',valid,
      limit:valid?Math.min(99,offer.available):0,amount:valid?amount:null});
  }
  return {revision,items,subtotal:items.every(i=>i.valid)?subtotal:null};
}

export async function customerCart(pool,session,native,action=null){
  const owner=session.customerId;
  return locked(pool,owner,async client=>{
    let row=(await client.query('SELECT cart_id,revision,pending FROM sandbox_customer_carts WHERE customer_id=$1',[owner])).rows[0];
    const save=async(cartId,pending)=>{
      const result=await client.query(`UPDATE sandbox_customer_carts SET cart_id=$2,pending=$3,
        revision=revision+1,updated_at=now() WHERE customer_id=$1 AND revision=$4
        RETURNING cart_id,revision,pending`,[owner,cartId,pending,row.revision]);
      if(!result.rowCount)throw new CartConflict('Cart changed');
      row=result.rows[0];
    };
    if(row?.pending){
      if(row.pending==='creating')throw new CartConflict('Unconfirmed cart creation');
      const observed=await native.read(session,row.cart_id);
      if(signature(observed.items)!==row.pending)throw new CartConflict('Unconfirmed quantity change');
      // Exact readback recovers the prior operation. Never repeat a write on this request.
      await save(row.cart_id,null);
      if(action)throw new CartConflict('Review recovered cart');
      return summary(session,native,observed,row.revision);
    }
    if(!action){
      if(!row)return {revision:0,items:[],subtotal:0};
      return summary(session,native,await native.read(session,row.cart_id),row.revision);
    }
    const {kind,variantId,quantity,revision}=action;
    if(kind!=='add'&&kind!=='set')throw new CartConflict('Invalid action');
    if(kind==='set'&&(!row||revision!==row.revision))throw new CartConflict('Stale cart');
    if(!row){
      const offer=await native.offer(session,variantId);
      if(offer.available<1)throw new CartConflict('Unavailable');
      row=(await client.query(`INSERT INTO sandbox_customer_carts(customer_id,pending)
        VALUES($1,'creating') RETURNING cart_id,revision,pending`,[owner])).rows[0];
      const empty=await native.create(session);
      await save(empty.id,null);
    }
    const cart=await native.read(session,row.cart_id);
    const line=cart.items.find(i=>i.variantId===variantId);
    if(kind==='set'&&!line)throw new CartConflict('Line missing');
    // Opening a variant already in the bag must never reset the customer's chosen quantity.
    if(kind==='add'&&line)return;
    const updated=await native.setQuantity(session,row.cart_id,variantId,kind==='add'?1:quantity,
      expected=>save(row.cart_id,signature(expected)));
    if(row.pending){
      if(signature(updated.items)!==row.pending)throw new CartConflict('Unexpected cart response');
      await save(row.cart_id,null);
    }
  });
}
