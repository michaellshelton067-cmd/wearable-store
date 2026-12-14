import {assistantReview} from './enterprise-commerce.mjs';
const schema={type:'object',additionalProperties:false,properties:{recommendations:{type:'array',items:{type:'string'}}},required:['recommendations']};
export async function enterpriseAssistant(metrics,{env=process.env,fetchImpl=fetch}={}){
 const baseline=assistantReview(metrics);
 if(env.AI_ASSISTANT_ENABLED!=='true')return baseline;
 if(!env.OPENAI_API_KEY||!env.AI_CONTENT_MODEL||!/^[A-Za-z0-9_.-]{1,100}$/.test(env.AI_CONTENT_MODEL))throw Error('AI assistant provider not configured');
 const aggregate=Object.fromEntries(['variants','price_records','editorial_records','editorial_complete'].map(k=>[k,metrics[k]]));
 const r=await fetchImpl('https://api.openai.com/v1/responses',{method:'POST',headers:{Authorization:'Bearer '+env.OPENAI_API_KEY,'Content-Type':'application/json'},redirect:'error',signal:AbortSignal.timeout(20000),body:JSON.stringify({model:env.AI_CONTENT_MODEL,store:false,max_output_tokens:1000,instructions:'Suggest up to five internal review steps using only the four aggregate counts supplied. No customer data, financial claims, production activation, external actions, or instructions to bypass verification. Explicitly distinguish incomplete information from zero.',input:JSON.stringify(aggregate),text:{format:{type:'json_schema',name:'commerce_review',strict:true,schema}}})});
 if(!r.ok)throw Error('AI assistant provider unavailable');
 const raw=await r.text();if(raw.length>65536)throw Error('Invalid AI assistant response');
 const result=JSON.parse(raw);if(result.status!=='completed')throw Error('AI assistant incomplete');
 const output=result.output?.flatMap(x=>x.type==='message'?x.content||[]:[]).find(x=>x.type==='output_text')?.text;
 const d=JSON.parse(output||'null');if(!d||!Array.isArray(d.recommendations)||d.recommendations.length<1||d.recommendations.length>5||d.recommendations.some(x=>typeof x!=='string'||!x.trim()||x.length>500))throw Error('Invalid AI assistant recommendations');
 return {mode:'ai-assisted-review',ai_generated:true,recommendations:d.recommendations,human_review_required:true,external_actions:false};
}
