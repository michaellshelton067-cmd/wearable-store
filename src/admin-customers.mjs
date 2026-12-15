import {randomUUID} from 'node:crypto';
export class CustomerError extends Error{
 constructor(status,message){super(message);this.status=status;}
}
function requireField(ok,message){if(!ok)throw new CustomerError(422,message);}
function field(value,max){
 requireField(typeof value==='string'&&value.length<=max&&!value.includes('\0'),'Invalid text or field length');
 return value.trim();
}
const fields=['name','email','phone','note','tags'];
export function normalizeProfile(input){
 requireField(input&&Object.keys(input).every(k=>fields.includes(k)||k==='revision'),'Unknown field');
 const name=field(input.name??'',120);
 const email=field(input.email??'',254).toLowerCase()||null;
 const phone=field(input.phone??'',32).replace(/[ ()-]/g,'')||null;
 requireField(name||email||phone,'Enter a name, email or phone');
 requireField(!email||/^[^@\s]+@[^@\s.]+(?:\.[^@\s.]+)+$/.test(email),'Invalid email address');
 requireField(!phone||/^\+[1-9]\d{6,14}$/.test(phone),'Use international phone format with + and country code');
 const note=field(input.note??'',2000);
 requireField(Array.isArray(input.tags??[])&&(input.tags??[]).length<=20,'Use up to 20 tags');
 const tags=[...new Set((input.tags??[]).map(tag=>field(tag,40).toLowerCase()).filter(Boolean))];
 requireField(tags.every(t=>!t.includes(',')),'Separate tags with commas');
 return {name,email,phone,note,tags};
}

export function customerStore(pool,transaction){
 async function get(id,c=pool){
  const result=await c.query(`SELECT p.*,coalesce((
   SELECT json_agg(e ORDER BY revision DESC) FROM (
    SELECT kind,revision,actor,fields,created_at FROM wearable_draft.customer_events
    WHERE customer_id=p.id ORDER BY revision DESC LIMIT 100
   ) e),'[]') timeline FROM wearable_draft.customers p WHERE id=$1`,[id]);
  if(!result.rowCount)throw new CustomerError(404,'Customer not found');
  return result.rows[0];
 }
 async function save(id,input){
  try{return await transaction(pool,async c=>{
   const current=id?(await c.query('SELECT * FROM wearable_draft.customers WHERE id=$1 FOR UPDATE',[id])).rows[0]:null;
   if(id&&!current)throw new CustomerError(404,'Customer not found');
   if(id&&current.revision!==input?.revision)throw new CustomerError(409,'Profile changed. Reload before editing.');
   const profile=normalizeProfile({...Object.fromEntries(fields.map(k=>[k,current?.[k]])),...input});
   const changes=fields.filter(k=>JSON.stringify(current?.[k])!==JSON.stringify(profile[k]));
   if(!changes.length)return get(id,c);
   const key=id||randomUUID();
   const values=[key,...fields.map(k=>profile[k])];
   if(id)await c.query('UPDATE wearable_draft.customers SET name=$2,email=$3,phone=$4,note=$5,tags=$6,revision=revision+1 WHERE id=$1',values);
   else await c.query('INSERT INTO wearable_draft.customers(id,name,email,phone,note,tags) VALUES($1,$2,$3,$4,$5,$6)',values);
   await c.query(`INSERT INTO wearable_draft.customer_events(customer_id,revision,kind,actor,fields)
    VALUES($1,$2,$3,'editor',$4)`,[key,(current?.revision??0)+1,id?'customer.updated':'customer.created',changes]);
   return get(key,c);
  });}catch(e){
   if(e.code==='23505')throw new CustomerError(409,'Email or phone already belongs to another profile');
   throw e;
  }
 }
 async function list({query='',tag='',page=1,sort='newest'}={}){
  requireField(Number.isInteger(page)&&page>0&&page<=100000,'Invalid page');
  const sorts={newest:'created_at DESC',oldest:'created_at',name:'lower(name)'};
  requireField(typeof sort==='string'&&Object.hasOwn(sorts,sort),'Invalid sort');
  const result=await pool.query(`WITH matches AS (
   SELECT id,name,email,phone,tags,created_at FROM wearable_draft.customers
   WHERE ($1='' OR strpos(lower(concat_ws(' ',name,email,phone)),lower($1))>0)
   AND ($2='' OR $2=ANY(tags))
  ) SELECT count(*)::int AS count,coalesce((SELECT json_agg(p) FROM (
   SELECT * FROM matches ORDER BY ${sorts[sort]},id LIMIT 20 OFFSET $3
  ) p),'[]') AS rows FROM matches`,[field(query,120),field(tag,40).toLowerCase(),(page-1)*20]);
  return {...result.rows[0],page,pageSize:20};
 }
 return {list,get,save};
}
