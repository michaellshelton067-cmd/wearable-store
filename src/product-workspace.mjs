import {searchProducts} from './product-search.mjs';
import {createHash,timingSafeEqual} from 'node:crypto';

export class ProductError extends Error {
  constructor(status,message) { super(message); this.status=status; }
}
function check(ok,status=403,message='Product access denied') {
  if (!ok) throw new ProductError(status,message);
}
const fields = new Map(Object.entries({
  name:'commerce', vendor:'commerce',description:'content',alt:'media',
  cost:'price',category:'merchandise',topic:'seo',intent:'seo'
}));
export function productActor(token,role,config=process.env.PRODUCT_STAFF) {
  check(typeof token==='string' && /^[a-f0-9]{64}$/.test(token));
  const digest=createHash('sha256').update(token).digest();
  let users;
  try { users=JSON.parse(config); } catch { check(false); }
  check(Array.isArray(users) && users.length<=100 &&
    new Set(users.map(u=>u.id)).size===users.length &&
    new Set(users.map(u=>u.digest)).size===users.length);
  const user=users.find(u=>typeof u.digest==='string' && /^[a-f0-9]{64}$/.test(u.digest) &&
    timingSafeEqual(digest,Buffer.from(u.digest,'hex')));
  check(user && typeof user.id==='string' && /^[a-zA-Z0-9_-]{1,48}$/.test(user.id) &&
    Array.isArray(user.grants) && Array.isArray(user.products));
  const can=grant=>(role==='editor'||(role==='reader'&&grant==='read')) &&
    (user.grants.includes('administrator')||user.grants.includes(grant));
  check(can('read'));
  return {id:user.id,can,scope:user.products.includes('*')?null:user.products};
}

function validate(key,value) {
  const valid=key==='cost' ? Number.isSafeInteger(value)&&value>=0 :
    typeof value==='string' && value.trim() && value.length<= (key==='description'?4000:160) &&
    !/[<>\x00-\x08\x0b-\x1f]/.test(value);
  check(valid && (key!=='intent'||['transactional','commercial','informational'].includes(value)),
    422,'Invalid '+key);
}
export function productWorkspace(pool,transaction) {
  async function detail(c,id,actor,lock=false) {
    check(!actor.scope || actor.scope.includes(id));
    const {rows:[row]}=await c.query(`SELECT p.product_id id,p.legacy_key,
      coalesce(d.revision,0) revision,coalesce(d.status,'draft') status,
      coalesce(d.fields,'{}') fields FROM wearable_draft.product_identity p
      LEFT JOIN wearable_draft.product_proposal d ON d.id=p.product_id
      WHERE p.product_id=$1 ${lock?'FOR UPDATE OF p':''}`,[id]);
    check(row,404,'Product unavailable');
    return row;
  }
  function visible(row,actor) {
    const fields={...row.fields};
    if (!actor.can('price')) delete fields.cost;
    return {...row,fields};
  }
  async function save(c,id,actor,input) {
    const {revision,patch,reason,operation}=input??{};
    check(Number.isSafeInteger(revision) && patch && typeof patch==='object' && !Array.isArray(patch) &&
      Object.keys(patch).length && typeof reason==='string' && reason.trim() && reason.length<=200 &&
      typeof operation==='string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(operation),
      422,'Invalid change request');
    for (const [key,value] of Object.entries(patch)) {
      check(fields.has(key)&&actor.can(fields.get(key)));
      validate(key,value);
    }
    check(!actor.scope || actor.scope.includes(id));
    await c.query('SELECT pg_advisory_xact_lock(hashtext($1))',[id]);
    const row=await detail(c,id,actor,true);
    check(row.revision===revision && row.status==='draft',409,'Revision conflict. Reload the product.');
    const changed=Object.keys(patch).filter(k=>row.fields[k]!==patch[k]);
    check(changed.length,422,'No changes');
    const next={...row,revision:revision+1,fields:{...row.fields,...patch}};
    await c.query(`INSERT INTO wearable_draft.product_proposal (id,revision,fields) VALUES ($1,$2,$3)
      ON CONFLICT (id) DO UPDATE SET fields=excluded.fields,revision=excluded.revision,updated_at=now()`,
      [id,next.revision,next.fields]);
    const audit=await c.query(`INSERT INTO wearable_draft.product_history
      (operation,id,revision,actor,reason,before_state,after_state,changed)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT DO NOTHING`,
      [operation,id,next.revision,actor.id,reason,row,next,changed]);
    check(audit.rowCount,409,'Operation already used');
    return visible(next,actor);
  }
  return {
    list:(actor,params)=>searchProducts(pool,actor,params),
    read:async(id,actor)=>visible(await detail(pool,id,actor),actor),
    save:(id,actor,input)=>transaction(pool,c=>save(c,id,actor,input))
  };
}
