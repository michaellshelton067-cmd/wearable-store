import {contentBrief} from './commerce-intelligence.mjs';
const schema={type:'object',additionalProperties:false,properties:{title:{type:'string'},description:{type:'string'},keyword:{type:'string'},review_note:{type:'string'}},required:['title','description','keyword','review_note']};
export async function generateContentDraft(productId,{env=process.env,fetchImpl=fetch}={}){
 const brief=contentBrief(productId);
 if(env.AI_CONTENT_ENABLED!=='true')return brief;
 if(!env.OPENAI_API_KEY||!env.AI_CONTENT_MODEL||!/^[A-Za-z0-9_.-]{1,100}$/.test(env.AI_CONTENT_MODEL))throw Error('AI content provider not configured');
 const r=await fetchImpl('https://api.openai.com/v1/responses',{method:'POST',headers:{Authorization:'Bearer '+env.OPENAI_API_KEY,'Content-Type':'application/json'},redirect:'error',signal:AbortSignal.timeout(20000),body:JSON.stringify({model:env.AI_CONTENT_MODEL,store:false,max_output_tokens:1500,instructions:'Draft a private product title, description, keyword and review note using only the provided reference catalog fields. Do not claim stock, authorization, medical benefits, verified specifications, guarantees, or live prices. Human review required.',input:JSON.stringify(brief.verified_input),text:{format:{type:'json_schema',name:'product_draft',strict:true,schema}}})});
 if(!r.ok)throw Error('AI content provider unavailable');
 const raw=await r.text();if(raw.length>131072)throw Error('Invalid AI response');
 const result=JSON.parse(raw);
 if(result.status!=='completed')throw Error('AI content incomplete');
 const output=result.output?.flatMap(x=>x.type==='message'?x.content||[]:[]).find(x=>x.type==='output_text')?.text;
 const draft=JSON.parse(output||'null');
 const limits={title:120,description:320,keyword:120,review_note:1000};
 if(!draft||Object.keys(draft).length!==4||Object.keys(limits).some(k=>typeof draft[k]!=='string'||!draft[k].trim()||draft[k].length>limits[k]))throw Error('Invalid AI draft');
 return {...brief,draft,mode:'ai-assisted-review',ai_generated:true,publication_enabled:false,human_review_required:true};
}
