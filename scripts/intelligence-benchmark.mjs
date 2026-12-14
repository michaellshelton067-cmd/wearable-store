import {performance} from 'node:perf_hooks';
import {catalog} from '../src/commerce.mjs';
import {reconcileInventory,pricingRule} from '../src/commerce-intelligence.mjs';
const now=Date.now(),observed_at=new Date(now).toISOString();
const rows=Array.from({length:100},(_,i)=>catalog.map(v=>({supplier_reference:'TEST-'+i,sku:v.sku,quantity:5,unit_cost_cents:10000,observed_at,evidence:'Synthetic benchmark'}))).flat();
const times=[];for(let i=0;i<50;i++){const start=performance.now();const r=reconcileInventory(rows,{now});if(r.items.length!==48||r.items[0].reported_units!==500)throw Error('Invalid reconciliation benchmark result');times.push(performance.now()-start);}
times.sort((a,b)=>a-b);const pricingStart=performance.now();for(let i=0;i<10000;i++)pricingRule({cost_cents:10000,shipping_cents:500,fee_bps:300,target_margin_bps:2000,minimum_cents:0,maximum_cents:20000});
const report={mode:'synthetic-local',supplier_observations:rows.length,reconciliation_iterations:times.length,p50_ms:Number(times[Math.floor(times.length*.5)].toFixed(2)),p95_ms:Number(times[Math.ceil(times.length*.95)-1].toFixed(2)),pricing_iterations:10000,pricing_total_ms:Number((performance.now()-pricingStart).toFixed(2))};
console.log(JSON.stringify(report));if(report.p95_ms>2000||report.pricing_total_ms>5000)throw Error('Local performance budget exceeded');
