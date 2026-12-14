import {createHash,randomBytes,timingSafeEqual} from 'node:crypto';
import {catalog} from './commerce.mjs';
import {emailPreview} from './commerce-services.mjs';
const reference=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,64}$/.test(v);
export async function emailSandbox(input,{env=process.env,fetchImpl=fetch}={}){
 const preview=emailPreview(input);
 if(env.EMAIL_SANDBOX_ENABLED!=='true'||typeof env.RESEND_TEST_API_KEY!=='string'||!/^re_[A-Za-z0-9_]+$/.test(env.RESEND_TEST_API_KEY))throw Error('Email sandbox not configured');
 // Resend's documented test recipient simulates delivery; never accept a recipient from the request.
 const idem=createHash('sha256').update(JSON.stringify(preview)).digest('hex');
 const r=await fetchImpl('https://api.resend.com/emails',{method:'POST',headers:{Authorization:'Bearer '+env.RESEND_TEST_API_KEY,'Content-Type':'application/json','Idempotency-Key':idem},body:JSON.stringify({from:'onboarding@resend.dev',to:['delivered@resend.dev'],subject:'Sandbox: '+preview.subject,text:preview.text}),redirect:'error',signal:AbortSignal.timeout(10000)});
 if(!r.ok)throw Error('Email sandbox unavailable');
 const result=await r.json();if(typeof result.id!=='string'||!/^[A-Za-z0-9_-]{1,100}$/.test(result.id))throw Error('Invalid email sandbox response');
 return {mode:'sandbox',provider:'resend',id:result.id,real_recipient:false,production_send_enabled:false};
}
export function shippingQuote(input,env=process.env){
 const {country,postal_code,quantity}=input||{};
 if(country!=='US'||typeof postal_code!=='string'||!/^\d{5}(-\d{4})?$/.test(postal_code)||!Number.isInteger(quantity)||quantity<1||quantity>48)throw Error('Invalid shipping quote');
 const rate=env.DRAFT_SHIPPING_FLAT_CENTS;
 if(typeof rate!=='string'||!/^\d{1,8}$/.test(rate))return {mode:'not_configured',quotes:[],carrier_verified:false,label_enabled:false};
 return {mode:'configured_estimate',quotes:[{service:'Standard shipping (draft)',amount_cents:Number(rate),currency:'USD'}],carrier_verified:false,label_enabled:false};
}
const hashToken=token=>createHash('sha256').update(token).digest('hex');
export const accountSchema=`
CREATE TABLE IF NOT EXISTS wearable_draft.account_sessions (
 token_hash text PRIMARY KEY, customer_reference text NOT NULL, expires_at timestamptz NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS wearable_draft.product_reviews (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, customer_reference text NOT NULL,
 product_id text NOT NULL, rating integer NOT NULL CHECK(rating BETWEEN 1 AND 5),
 review_text text NOT NULL CHECK(char_length(review_text)<=1000),
 state text NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','approved_internal','rejected')),
 created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(customer_reference,product_id)
);`;
export function accountStore(pool){
 async function createSession(customer_reference){
 if(!reference(customer_reference))throw Error('Invalid customer reference');
 const customer=(await pool.query("SELECT 1 FROM wearable_draft.business_records WHERE kind='customer' AND reference=$1 AND state<>'canceled'",[customer_reference])).rowCount;
 if(!customer)throw Error('Invalid customer reference');
 const token=randomBytes(32).toString('hex');
 await pool.query("INSERT INTO wearable_draft.account_sessions(token_hash,customer_reference,expires_at) VALUES($1,$2,now()+interval '15 minutes')",[hashToken(token),customer_reference]);
 return {token,expires_in_seconds:900,mode:'private-test'};
 }
 async function account(token){
 if(typeof token!=='string'||!/^[a-f0-9]{64}$/.test(token))return null;
 const row=(await pool.query("SELECT s.customer_reference,r.payload FROM wearable_draft.account_sessions s JOIN wearable_draft.business_records r ON r.kind='customer' AND r.reference=s.customer_reference WHERE s.token_hash=$1 AND s.expires_at>now() AND r.state<>'canceled'",[hashToken(token)])).rows[0];
 return row?{reference:row.customer_reference,segment:row.payload.segment,consent:row.payload.consent,mode:'private-test'}:null;
 }
 async function review(token,input){
 const owner=await account(token);if(!owner)throw Error('Invalid account session');
 const {product_id,rating,review_text}=input||{};
 if(!catalog.some(v=>v.id===product_id)||!Number.isInteger(rating)||rating<1||rating>5||typeof review_text!=='string'||!review_text.trim()||review_text.length>1000)throw Error('Invalid review');
 try{const r=(await pool.query('INSERT INTO wearable_draft.product_reviews(customer_reference,product_id,rating,review_text) VALUES($1,$2,$3,$4) RETURNING id,product_id,rating,state',[owner.reference,product_id,rating,review_text.trim()])).rows[0];return {...r,public:false};}catch(e){if(e.code==='23505')throw Error('Revision conflict; review already exists');throw e;}
 }
 async function moderate(id,state){
 if(typeof id!=='string'||!/^\d{1,18}$/.test(id)||!['approved_internal','rejected'].includes(state))throw Error('Invalid moderation request');
 const r=(await pool.query("UPDATE wearable_draft.product_reviews SET state=$2 WHERE id=$1 AND state='pending' RETURNING id,product_id,rating,state",[id,state])).rows[0];if(!r)throw Error('Revision conflict; review unavailable');return {...r,public:false};
 }
 async function listReviews(){return {items:(await pool.query('SELECT id,product_id,rating,review_text,state,created_at FROM wearable_draft.product_reviews ORDER BY id DESC LIMIT 100')).rows,publication_enabled:false};}
 return {createSession,account,review,moderate,listReviews};
}
