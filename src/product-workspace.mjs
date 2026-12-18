import {categoryAction,categoryState} from './product-category.mjs';
import {adjustments} from './product-adjustment.mjs';
import {presets} from './product-presets.mjs';
import {externalReports,reportMapping} from './product-integrations.mjs';
import {seoWorkspace} from './product-seo.mjs';
import {releaseService} from './product-release.mjs';
import {batchService} from './product-batch.mjs';
import {readiness} from './product-readiness.mjs';
import {productLinks} from './product-links.mjs';
import {productProjection} from './product-schema.mjs';
import {discovery} from './product-discovery.mjs';
import {metadataChecks,renderedMetadata} from './product-metadata.mjs';
import {reserveRoute,routesFor,routePath} from './product-routes.mjs';
import {assetRequest,galleryValid} from './product-assets.mjs';
import {observeStock} from './product-stock.mjs';
import {priceContext,validPriceScope} from './product-pricing.mjs';
import {inspect,permissions} from '../admin/product-rules.mjs';
import {nativeDraft} from './native-product.mjs';
import {searchProducts} from './product-search.mjs';
import {createHash,timingSafeEqual} from 'node:crypto';

export class ProductError extends Error {
  constructor(status,message) { super(message); this.status=status; }
}
function check(ok,status=403,message='Product access denied') {
  if (!ok) throw new ProductError(status,message);
}
const fields=new Map(Object.entries(permissions));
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

function validate(actor,input){
  const {revision,patch,reason,operation}=input??{};
  check(Number.isSafeInteger(revision)&&patch&&typeof patch==='object'&&!Array.isArray(patch)&&
    Object.keys(patch).length&&typeof reason==='string'&&reason.trim()&&reason.length<=200&&
    typeof operation==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(operation),
    422,'Invalid change request');
  for(const key of Object.keys(patch))check(fields.has(key)&&actor.can(fields.get(key)));
  const error=inspect(patch).issues.find(i=>i.severity==='blocker'&&Object.hasOwn(patch,i.field));
  check(!error,422,'Invalid '+error?.field);
}
export function productWorkspace(pool,transaction) {
  async function approvedTargets(c,row,actor){
    if(!row.fields.canonical)return [];
    const {rows}=await c.query(`SELECT page->>'path' AS path,page->>'locale' AS locale,r.state AS status
      FROM wearable_draft.product_release r CROSS JOIN LATERAL jsonb_array_elements(r.snapshot->'discovery'->'pages') AS page
      WHERE r.state='active' AND r.id<>$1 AND ($2::text[] IS NULL OR r.id=ANY($2))
      AND page->>'canonical'=$3 AND page->>'canonical'=$4 || (page->>'path')
      AND NOT (page ? 'variant')`,[row.id,actor.scope,row.fields.canonical,process.env.PRIVATE_PRODUCT_ORIGIN]);
    return rows;
  }
  async function detail(c,id,actor,lock=false) {
    check(!actor.scope || actor.scope.includes(id));
    const {rows:[row]}=await c.query(`SELECT p.product_id id,p.legacy_key,d.updated_at,
      coalesce(d.revision,0) revision,coalesce(d.status,'draft') status,
      coalesce(d.fields,'{}') fields FROM wearable_draft.product_identity p
      LEFT JOIN wearable_draft.product_proposal d ON d.id=p.product_id
      WHERE p.product_id=$1 ${lock?'FOR UPDATE OF p':''}`,[id]);
    check(row,404,'Product unavailable');
    if(!row.fields.variants){
      const {rows}=await c.query(`SELECT i.variant_id id,i.sku,jsonb_build_object('Size',v.size::text) options,v.gtin
        FROM wearable_draft.variant_identity i JOIN wearable_draft.variants v USING(sku)
        WHERE product_id=$1 ORDER BY v.size`,[id]);
      if(rows.length)row.fields.variants=rows.map(v=>{if(!v.gtin)delete v.gtin;return v;});
    }
    return row;
  }
  function visible(row,actor) {
    const fields={...row.fields};
    if (!actor.can('price')) {delete fields.cost;delete fields.prices;delete fields.promotion;delete fields.priceList;}
    return {...row,fields};
  }
  async function save(c,id,actor,input) {
    const {revision,patch,reason,operation}=input??{};
    const archive=input?.action==='archive';
    if(archive){
      check(actor.can('archive'));
      check(typeof reason==='string'&&reason.trim()&&reason.length<=200&&typeof operation==='string'&&
        /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(operation)&&!patch,422,'Invalid archive');
    }else validate(actor,input);
    check(!actor.scope || actor.scope.includes(id));
    await c.query('SELECT pg_advisory_xact_lock(hashtext($1))',[id]);
    const row=await detail(c,id,actor,true);
    check(row.revision===revision && row.status==='draft',409,'Revision conflict. Reload the product.');
    const pending=await c.query("SELECT 1 FROM wearable_draft.product_release WHERE id=$1 AND state IN ('scheduled','retry')",[id]);
    check(!pending.rowCount,409,'Reconcile scheduled revision before editing');
    if(patch?.translation){
      const {locale,content}=patch.translation;
      const prior=row.fields.translations?.[locale]?.content||{};
      for(const key of new Set([...Object.keys(prior),...Object.keys(content)])){
        if(prior[key]!==content[key]&&['title','meta','slug','topic','secondary','intent','socialTitle','socialDescription'].includes(key))check(actor.can('seo'));
      }
      const ids=content.related?.split(',').map(s=>s.trim()).filter(Boolean)||[];
      if(ids.length){
        const linked=await c.query(`SELECT p.product_id FROM wearable_draft.product_identity p
          LEFT JOIN wearable_draft.product_proposal d ON d.id=p.product_id
          WHERE p.product_id=ANY($1) AND p.product_id<>$2 AND coalesce(d.status,'draft')<>'archived'`,[ids,id]);
        check(linked.rowCount===ids.length&&ids.every(v=>!actor.scope||actor.scope.includes(v)),422,'Unavailable related product');
      }
    }
    if(patch&&Object.hasOwn(patch,'gallery')){
      check(galleryValid(patch.gallery,row.fields.variants),422,'Invalid media assignment');
      for(const {asset} of patch.gallery){
        const result=await assetRequest(id,actor,{action:'check',asset}).catch(()=>null);
        check(result?.approved===true,422,'Independent rights approval required');
      }
    }
    if(patch?.prices){
      const context=await priceContext(row).catch(()=>null);
      check(context,503,'Native price verification unavailable');
      check(validPriceScope(row,context,patch.prices),422,'Invalid native price scope');
    }
    if(patch?.variants){
      await c.query('SELECT pg_advisory_xact_lock(784211003)');
      const {rows}=await c.query('SELECT variant_id FROM wearable_draft.variant_identity WHERE product_id=$1',[id]);
      const fresh=patch.variants.filter(v=>!v.id);
      check(rows.length+fresh.length===patch.variants.length&&rows.every(r=>patch.variants.some(v=>v.id===r.variant_id)),
        422,'Keep every native variant ID. Retire unwanted variants explicitly.');
      if(fresh.length){
        check(!fresh.some(v=>v.retired||v.media&&!actor.can('media')),422,'Invalid new variant');
        const requested=fresh.map(v=>v.sku.toUpperCase());
        const collision=await c.query(`SELECT 1 FROM wearable_draft.variant_identity WHERE upper(sku)=ANY($1)
          UNION ALL SELECT 1 FROM wearable_draft.variant_proposal_key WHERE proposed_sku=ANY($1)`,[requested]);
        check(!collision.rowCount,409,'SKU already assigned');
        const created=await nativeDraft(operation,row.fields.name||row.legacy_key,fresh,undefined,undefined,id).catch(()=>null);
        check(created?.id===id,503,'Reconcile native variants before retry');
        for(const v of created.mapped){
          await c.query('INSERT INTO wearable_draft.variant_identity(variant_id,product_id,sku) VALUES ($1,$2,$3)',[v.id,id,v.sku]);
          fresh.find(r=>r.sku===v.sku).id=v.id;
        }
      }
      for(const v of patch.variants){
        const old=row.fields.variants?.find(r=>r.id===v.id);
        if(v.media!==old?.media)check(actor.can('media'));
        const sku=v.sku.toUpperCase(),gtin=v.gtin?.padStart(14,'0')??null;
        const conflict=await c.query(`SELECT 1 FROM wearable_draft.variant_identity i
          LEFT JOIN wearable_draft.variants d USING(sku)
          WHERE i.variant_id<>$1 AND (upper(i.sku)=$2 OR lpad(d.gtin,14,'0')=$3)`,[v.id,sku,gtin]);
        check(!conflict.rowCount,409,'Identifier already assigned');
        try{
          await c.query(`INSERT INTO wearable_draft.variant_proposal_key(variant_id,proposed_sku,gtin)
            VALUES ($1,$2,$3) ON CONFLICT (variant_id) DO UPDATE SET proposed_sku=excluded.proposed_sku,
            gtin=excluded.gtin`,[v.id,sku,gtin]);
        }catch(error){
          if(error.code==='23505')throw new ProductError(409,'Identifier already reserved');
          throw error;
        }
      }
    }

    if(archive)await c.query("UPDATE wearable_draft.product_release SET state='withdrawn' WHERE id=$1 AND state IN ('active','review')",[id]);
    const changed=archive?['status']:Object.keys(patch).filter(k=>row.fields[k]!==patch[k]);
    check(changed.length,422,'No changes');
    const next={...row,status:archive?'archived':'draft',revision:revision+1,fields:{...row.fields,...patch}};
    if(patch?.promotion){
      check(row.fields.variants?.some(v=>v.id===patch.promotion.variant&&!v.retired),422,'Choose an existing variant');
      const list=await nativeDraft(operation,row.fields.name||row.legacy_key,[],undefined,undefined,undefined,
        {...patch.promotion,product:id}).catch(()=>null);
      check(list,503,'Reconcile native price list before retry');
      next.fields.priceList=list;
    }
    if(patch?.slug!==undefined)check(await reserveRoute(c,next,'en',patch.slug,operation,actor),409,'Reserved or conflicting handle');
    if(next.fields.canonical){
      const result=discovery({...next,routes:await routesFor(c,id)},undefined,await approvedTargets(c,next,actor));
      check(result.pages.some(p=>p.locale==='en')&&!result.issues.length,422,'Unverified canonical target');
    }
    if(patch?.translation){
      const {locale,content}=patch.translation;
      if(content.slug!==undefined){
        check(locale!=='en'||!patch.slug,422,'One English handle per revision');
        check(await reserveRoute(c,next,locale,content.slug,operation,actor),409,'Reserved or conflicting handle');
      }
      const revision=await assetRequest(id,actor,{action:'editorial',operation,locale,content}).catch(()=>null);
      check(revision?.identity,503,'Localized revision unavailable. Retry the same operation.');
      next.fields.translations={...row.fields.translations,[locale]:{content,identity:revision.identity}};
      delete next.fields.translation;
    }
    await c.query(`INSERT INTO wearable_draft.product_proposal (id,revision,fields,status) VALUES ($1,$2,$3,$4)
      ON CONFLICT (id) DO UPDATE SET status=excluded.status,fields=excluded.fields,revision=excluded.revision,updated_at=now()`,
      [id,next.revision,next.fields,next.status]);
    const audit=await c.query(`INSERT INTO wearable_draft.product_history
      (operation,id,revision,actor,reason,before_state,after_state,changed)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT DO NOTHING`,
      [operation,id,next.revision,actor.id,reason,row,next,changed]);
    check(audit.rowCount,409,'Operation already used');
    return visible(next,actor);
  }
  async function create(actor,input){
    check(actor.can('commerce')&&!actor.scope);
    validate(actor,input);
    check(input.revision===0 && !input.patch.promotion && !input.patch.translation && !Object.hasOwn(input.patch,'gallery') && !input.patch.prices && input.patch.name && !input.action,422,'Name required');
    if(input.patch.slug)check(routePath(input.patch.slug,'en'),422,'Reserved handle');
    const {operation}=input;
    if(input.source){
      const original=await detail(pool,input.source,actor);
      check(input.sourceRevision===original.revision,409,'Source revision changed');
      const copy=Object.fromEntries(Object.entries(original.fields).filter(([key])=>
        actor.can(fields.get(key))&&!['cost','slug','alt','variants','prices','gallery','promotion'].includes(key)));
      input={...input,patch:{...copy,...input.patch}};
      validate(actor,input);
    }
    check(!input.patch.variants?.some(v=>v.id||v.retired),422,'New variants cannot have an existing ID or be retired');
    if(input.patch.variants?.some(v=>v.media))check(actor.can('media'));
    await pool.query(`INSERT INTO wearable_draft.product_creation(operation,actor,request)
      VALUES ($1,$2,$3) ON CONFLICT DO NOTHING`,[operation,actor.id,input]);
    return transaction(pool,async c=>{
      const {rows:[job]}=await c.query(`SELECT product_id FROM wearable_draft.product_creation
        WHERE operation=$1 AND actor=$2 AND request=$3 FOR UPDATE`,[operation,actor.id,input]);
      check(job,409,'Operation conflict');
      if(job.product_id)return visible(await detail(c,job.product_id,actor),actor);
      if(input.patch.variants){
        await c.query('SELECT pg_advisory_xact_lock(784211003)');
        for(const variant of input.patch.variants){
          const conflict=await c.query(`SELECT 1 FROM wearable_draft.variant_identity WHERE upper(sku)=$1
            UNION ALL SELECT 1 FROM wearable_draft.variant_proposal_key WHERE proposed_sku=$1 OR gtin=$2
            UNION ALL SELECT 1 FROM wearable_draft.variants WHERE upper(sku)=$1 OR lpad(gtin,14,'0')=$2`,
            [variant.sku.toUpperCase(),variant.gtin?.padStart(14,'0')??null]);
          check(!conflict.rowCount,409,'Identifier already reserved');
        }
      }
      if(input.patch.slug){
        await c.query('SELECT pg_advisory_xact_lock(784211004)');
        const prior=await c.query('SELECT 1 FROM wearable_draft.product_route WHERE path=$1',[routePath(input.patch.slug,'en')]);
        check(!prior.rowCount,409,'Reserved or conflicting handle');
      }
      let native;
      try{native=await nativeDraft(operation,input.patch.name,input.patch.variants);}
      catch{throw new ProductError(503,'Medusa draft unconfirmed. Retry the same operation.');}
      const {id,mapped}=native;
      await c.query('INSERT INTO wearable_draft.product_identity(product_id,legacy_key) VALUES ($1,$2)',[id,'private-draft-'+operation]);
      for(const v of mapped)await c.query('INSERT INTO wearable_draft.variant_identity(variant_id,product_id,sku) VALUES ($1,$2,$3)',[v.id,id,v.sku]);
      const result=await save(c,id,actor,mapped.length?{...input,patch:{...input.patch,variants:mapped}}:input);
      await c.query('UPDATE wearable_draft.product_creation SET product_id=$1 WHERE operation=$2',[id,operation]);
      return result;
    });
  }
  return {
    create,
    category:categoryAction(pool,transaction,check),
    adjust:adjustments({pool,transaction,detail,check}),
    presets:presets({pool,transaction,check,validate}),
    reports:async(id,actor)=>{
      check(actor.can('seo'));
      await detail(pool,id,actor);
      const result=await externalReports(id);
      const mapping=reportMapping();
      if(mapping&&result.source==='authorized provider read'){
        await pool.query(`INSERT INTO wearable_draft.product_search_observation(id,mapping,search,indexing)
          VALUES($1,$2,$3,$4) ON CONFLICT(id) DO UPDATE SET mapping=excluded.mapping,
          search=excluded.search,indexing=excluded.indexing,checked_at=now()`,[id,mapping,result.search,result.indexing]);
      }
      return result;
    },
    seo:actor=>seoWorkspace(pool,actor),
    releases:releaseService(pool,transaction,productWorkspace,check),
    batch:batchService({pool,transaction,check,validate,detail,save,ProductError}),
    cover:async(id,actor)=>{
      check(actor.can('read'));
      const row=await detail(pool,id,actor);
      const primary=row.fields.gallery?.find(v=>v.role==='primary');
      check(row.status!=='archived'&&primary,404,'No cover');
      const source=await assetRequest(id,actor,{action:'derivative',asset:primary.asset}).catch(()=>null);
      const key=Object.keys(source?.files||{}).filter(k=>k.endsWith('.webp')).sort((a,b)=>parseInt(a)-parseInt(b))[0];
      check(key,404,'Cover unavailable');
      return {thumbnail:source.files[key]};
    },
    assets:async(id,actor,input)=>{
      check(actor.can('media'));
      const row=await detail(pool,id,actor);
      check(row.status==='draft'&&['list','upload','approve','thumbnail'].includes(input.action));
      if(input.action==='approve')check(actor.can('approval'));
      return assetRequest(id,actor,input).catch(()=>{throw new ProductError(422,'Check file, rights, reviewer and private CMS connection');});
    },
    list:(actor,params)=>searchProducts(pool,actor,params),
    read:async(id,actor)=>{
      const row=await detail(pool,id,actor);
      row.inspection=(await pool.query(`SELECT i.checked_at,i.revision,i.results FROM wearable_draft.product_inspection i
        JOIN wearable_draft.product_release r USING(id,revision) WHERE i.id=$1 AND r.state='active'`,[id])).rows[0];
      row.history=(await pool.query('SELECT revision,actor,changed,created_at FROM wearable_draft.product_history WHERE id=$1 ORDER BY revision DESC LIMIT 50',[id])).rows;
      row.release=(await pool.query('SELECT revision,operation,state,due,fault,attempts FROM wearable_draft.product_release WHERE id=$1 AND revision=$2',[id,row.revision])).rows[0];
      row.links=await productLinks(pool,row,actor);
      row.overlap=await metadataChecks(pool,row);
      row.head=renderedMetadata(row.fields);
      row.routes=await routesFor(pool,id);
      row.discovery=discovery(row,undefined,await approvedTargets(pool,row,actor));
      row.adjustments=(await pool.query('SELECT operation,actor,request,state,created_at FROM wearable_draft.product_adjustment WHERE id=$1 ORDER BY created_at DESC LIMIT 30',[id])).rows;
      row.inventory=await observeStock(pool,row).catch(()=>null);
      {
        row.pricing=await priceContext(row).catch(()=>null);
        if(row.pricing){
          const {rows}=await pool.query(`SELECT i.variant_id id,coalesce(v.retail_price_cents,v.reference_price_cents) amount
            FROM wearable_draft.variant_identity i JOIN wearable_draft.variants v USING(sku) WHERE product_id=$1`,[id]);
          row.pricing.discrepancies=rows.filter(r=>{
            const base=row.pricing.prices.filter(p=>p.currency==='USD'&&p.id===r.id&&!p.region&&!p.list&&!p.restricted);
            return base.length!==1||base[0].amount!==r.amount;
          });
        }
      }
      row.preview=productProjection(row,row.discovery.pages[0]||{locale:'en',path:null});
      row.categoryState=await categoryState(pool,row.fields.category);
      row.readiness=await readiness(row,actor);
      const current=row.readiness[0];
      const amounts=current.feed.map(v=>v.amount).filter(Number.isSafeInteger);
      const summary={stock:current.feed.length&&current.feed.every(v=>Number.isSafeInteger(v.available))?'verified':'unknown',
        ready:current.ready,schema:!current.issues.some(i=>i.reason.includes('schema')),
        orphan:row.links?.orphan??true,low:amounts.length?Math.min(...amounts):null,high:amounts.length?Math.max(...amounts):null};
      await pool.query(`INSERT INTO wearable_draft.product_checks(id,revision,checks,summary)
        VALUES($1,$2,$3,$4) ON CONFLICT(id,revision) DO UPDATE SET checks=excluded.checks,summary=excluded.summary,checked_at=now()`,
        [id,row.revision,JSON.stringify(row.readiness.map(({locale,issues})=>({locale,issues}))),summary]);
      if(!actor.can('price'))delete row.pricing;
      return visible(row,actor);
    },
    save:async(id,actor,input)=>{
      if(input?.patch){
        validate(actor,input);
        check(!actor.scope||actor.scope.includes(id));
        await pool.query(`INSERT INTO wearable_draft.product_edit_request(operation,actor,product_id,request)
          SELECT $1,$2,product_id,$4 FROM wearable_draft.product_identity WHERE product_id=$3
          ON CONFLICT DO NOTHING`,[input.operation,actor.id,id,input]);
        return transaction(pool,async c=>{
          const request=await c.query(`SELECT operation FROM wearable_draft.product_edit_request
            WHERE operation=$1 AND actor=$2 AND product_id=$3 AND request=$4 FOR UPDATE`,[input.operation,actor.id,id,input]);
          check(request.rowCount,409,'Operation conflict');
          const {rows:[prior]}=await c.query(`SELECT after_state FROM wearable_draft.product_history
            WHERE operation=$1 AND actor=$2 AND id=$3`,[input.operation,actor.id,id]);
          if(prior)return visible(prior.after_state,actor);
          return save(c,id,actor,structuredClone(input));
        });
      }
      return transaction(pool,async c=>{
      if(input?.action!=='restore')return save(c,id,actor,input);
      check(actor.can('administrator')&&(!actor.scope||actor.scope.includes(id)));
      check(Number.isSafeInteger(input.from)&&input.from<input.revision,422,'Choose a prior revision');
      const {rows:[record]}=await c.query('SELECT after_state FROM wearable_draft.product_history WHERE id=$1 AND revision=$2',[id,input.from]);
      check(record,404,'Revision unavailable');
      const patch=Object.fromEntries(Object.entries(record.after_state.fields).filter(([key])=>
        fields.has(key)&&!['variants','prices','cost','promotion'].includes(key)));
      return save(c,id,actor,{operation:input.operation,revision:input.revision,reason:input.reason,patch});
      });
    }
  };
}
