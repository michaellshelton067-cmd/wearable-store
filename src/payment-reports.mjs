import {ensure} from './payment-staff.mjs';

export async function paymentReport(pool,{days=30,provider='',state='',currency=''}){
 ensure([1,7,30,90].includes(days)&&['','stripe','paypal'].includes(provider));
 ensure(['','pending','authorized','canceled','paid','refunding','refunded'].includes(state));
 ensure(typeof currency==='string'&&(!currency||/^[a-z]{3}$/.test(currency)));
 const rows=(await pool.query(`WITH attempts AS (
  SELECT p.*,e.started,e.retried,e.declined,
   p.capture_id IS NOT NULL AND p.state IN ('paid','refunding','refunded') AS captured,
   CASE WHEN p.state='refunded' THEN p.amount ELSE p.refunded_minor END AS returned,
   EXISTS(SELECT FROM wearable_draft.payment_disputes d WHERE d.payment_id=p.id) AS disputed
  FROM sandbox_payments p JOIN LATERAL (
   SELECT min(created_at) FILTER(WHERE kind='pending') AS started,
    bool_or(kind='access.redeemed' AND created_at>=(SELECT min(created_at) FROM sandbox_payment_events h
     WHERE h.payment_id=p.id AND h.kind='pending')) AS retried,
    bool_or(kind='recovery.declined') AS declined
   FROM sandbox_payment_events WHERE payment_id=p.id
  ) e ON true WHERE p.provider IS NOT NULL AND e.started>=now()-$1::int*interval '1 day' AND e.started<=now()
   AND ($2='' OR p.provider=$2) AND ($3='' OR p.state=$3) AND ($4='' OR p.currency=$4)
 ) SELECT (started AT TIME ZONE 'UTC')::date::text AS day_utc,provider,currency,
  count(*) AS attempts,count(*) FILTER(WHERE captured) AS captured,
  round(100*avg(captured::int),2) AS captured_pct,count(*) FILTER(WHERE declined) AS declined_attempts,
  count(*) FILTER(WHERE disputed) AS disputed,count(*) FILTER(WHERE retried) AS resumed,
  count(*) FILTER(WHERE retried AND captured) AS recovered,
  sum(CASE WHEN captured THEN amount ELSE 0 END) AS collected,
  sum(returned) AS refunded,sum(CASE WHEN state IN ('pending','authorized') THEN amount ELSE 0 END) AS outstanding
 FROM attempts GROUP BY 1,2,3 ORDER BY 1 DESC,2,3`,[days,provider,state,currency])).rows;
 return rows;
}
