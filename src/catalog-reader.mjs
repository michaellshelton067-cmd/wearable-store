import {createServer} from 'node:http';
import {privateProductRequest,resolveReleasePath} from './product-publication.mjs';

export function readerConfig(env){
  const db=new URL(env.CATALOG_DATABASE_URL),port=Number(env.CATALOG_PORT||8197);
  if(env.RAILWAY_PUBLIC_DOMAIN||env.RAILWAY_TCP_PROXY_DOMAIN||env.ADMIN_ACCESS_TOKEN||env.ADMIN_READER_TOKEN||
    env.MEDUSA_PRODUCT_DRAFT_TOKEN||env.CUSTOMER_DATABASE_URL||env.DATABASE_URL||env.PRODUCT_ASSET_TOKEN||
    env.PAYLOAD_READER_KEY||env.PGPASSWORD||!Number.isInteger(port)||port<1||port>65535||
    !/^[a-f0-9]{64}$/.test(env.PRODUCT_READ_TOKEN||'')||env.PRODUCT_READ_TOKEN===env.MEDUSA_INTERNAL_READ_TOKEN||
    env.PRODUCT_READ_TOKEN===env.PRODUCT_DERIVATIVE_TOKEN||env.PRODUCT_READ_TOKEN===env.PRIVATE_PREVIEW_PASSWORD||
    !['postgresql:','postgres:'].includes(db.protocol)||!db.username||db.hostname!=='127.0.0.1'||db.search||db.hash)
    throw Error('Separate local catalog credentials required');
  return {port,connectionString:db.href};
}

export async function verifyReader(pool){
  const {rows:[row]}=await pool.query(`SELECT
    current_setting('transaction_read_only')='on' AND
    has_table_privilege('wearable_draft.storefront_releases','SELECT') AND
    has_table_privilege('wearable_draft.storefront_withdrawals','SELECT') AND
    NOT EXISTS (
      SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
      WHERE n.nspname IN ('wearable_draft','public') AND c.relkind IN ('r','p','v','m') AND (
        has_table_privilege(c.oid,'INSERT,UPDATE,DELETE,TRUNCATE') OR has_any_column_privilege(c.oid,'INSERT,UPDATE') OR
        (c.oid NOT IN ('wearable_draft.storefront_releases'::regclass,'wearable_draft.storefront_withdrawals'::regclass)
          AND has_any_column_privilege(c.oid,'SELECT'))
      )
    ) AS restricted`);
  if(!row?.restricted)throw Error('Catalog role is overprivileged or not configured');
}

export async function readCatalog(pool,path){
  const {rows}=await pool.query('SELECT snapshot,activated_at FROM wearable_draft.storefront_releases ORDER BY id');
  return resolveReleasePath(rows,path,async base=>
    (await pool.query('SELECT 1 FROM wearable_draft.storefront_withdrawals WHERE path=$1 LIMIT 1',[base])).rowCount>0);
}

export function catalogServer(pool,env=process.env){
  const server=createServer(async(req,res)=>{
    const send=(code,data)=>{res.writeHead(code,{'Content-Type':'application/json','Cache-Control':'private, no-store',
      'X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow, noarchive'});res.end(JSON.stringify(data));};
    const fail=code=>send(code,{error:'Catalog unavailable'});
    if(req.headers.host!=='127.0.0.1:'+server.address().port||req.headers.origin)return fail(403);
    if(req.method!=='GET')return fail(405);
    if(!privateProductRequest(req.headers,env))return fail(401);
    try{
      const url=new URL(req.url,'http://127.0.0.1');
      const path=url.searchParams.get('path');
      if(url.pathname!=='/api/internal/product-preview'||url.searchParams.size!==1||!path||
        !path.startsWith('/')||path.startsWith('//')||path.length>1024||/[\x00-\x1f\\#]/.test(path))return fail(404);
      const data=await readCatalog(pool,path);
      return data?send(200,data):fail(404);
    }catch{return fail(503);}
  });
  return server;
}
