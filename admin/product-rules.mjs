import {resolveMetadata} from './product-metadata.mjs';
import {priceError} from './price-rules.mjs';
import {matrixError} from './variant-rules.mjs';
export const groups={
  General:{name:'Name / H1',slug:'Handle',brand:'Brand',vendor:'Vendor',category:'Category',collections:'Collections',tags:'Tags',type:'Physical product type'},
  Merchandising:{categoryIntro:'Category page introduction',collectionIntro:'Collection page introduction'},
  Content:{summary:'Short description',intro:'Introduction',features:'Features',description:'Description',specs:'Specifications',box:'Box contents',compatibility:'Compatibility',sizing:'Sizing',delivery:'Delivery',returns:'Warranty and returns',faq:'FAQ',comparison:'Comparison'},
  Shipping:{width:'Width (mm)',height:'Height (mm)',length:'Length (mm)',weight:'Weight (g)',shipping:'Shipping profile'},
  Attributes:{attributes:'Typed attributes (one name|type|value per line, type text, number or boolean)'},
  Discovery:{canonical:'Approved HTTPS canonical override',indexing:'Intended indexing',follow:'Intended link policy',snippet:'Snippet policy',imagePreview:'Image preview',variantPolicy:'Variant landing pages'},
  Social:{socialTitle:'Social title',socialDescription:'Social description'},
  SEO:{topic:'Primary topic',secondary:'Secondary topics',intent:'Search intent',title:'Title override',meta:'Description override'}
};
export const choices={intent:['transactional','commercial','informational'],indexing:['index','noindex'],follow:['follow','nofollow'],
  snippet:['allow','nosnippet'],imagePreview:['none','standard','large'],variantPolicy:['parent','separate']};
export const permissions={
  ...Object.fromEntries(Object.entries(groups).flatMap(([group,items])=>Object.keys(items).map(key=>[key,
    ({General:'commerce',Merchandising:'merchandise',Content:'content',Shipping:'commerce',Attributes:'commerce',Discovery:'seo',Social:'seo',SEO:'seo'})[group]]))),
  translation:'content',promotion:'price',gallery:'media',prices:'price',variants:'commerce',category:'merchandise',collections:'merchandise',tags:'merchandise',alt:'media',cost:'price'
};
export const localizedFields={name:'Name / H1',slug:'Handle',...groups.Content,...groups.SEO,...groups.Social,related:'Related product IDs (comma separated)'};
export function translationError(input){
  if(!input||typeof input.locale!=='string'||!/^[a-z]{2}(-[A-Z]{2})?$/.test(input.locale)||
    Object.keys(input).some(k=>!['locale','content'].includes(k))||!input.content||Array.isArray(input.content)||
    typeof input.content!=='object'||!Object.keys(input.content).length)return 'Choose a language and supply localized content';
  for(const [key,value] of Object.entries(input.content)){
    if(!Object.hasOwn(localizedFields,key)||typeof value!=='string')return 'Invalid translation field';
    if(value==='')continue;
    if(key==='related'){
      const ids=value.split(',').map(s=>s.trim());
      if(ids.length>12||new Set(ids).size!==ids.length||ids.some(id=>!/^prod_[A-Za-z0-9]+$/.test(id)))return 'Invalid related product';
    }else if(inspect({[key]:value}).issues.some(i=>i.field===key&&i.severity==='blocker'))return 'Invalid localized '+key;
  }
}
export function inspect(fields){
  const issues=[];
  function issue(field,reason,remedy,severity='warning'){
    issues.push({version:1,field,reason,remedy,severity,owner:permissions[field],evidence:String(fields[field]??'').length});
  }
  for(const [key,value] of Object.entries(fields)){
    if(key==='translation'){
      const error=translationError(value);
      if(error)issue(key,error,'Correct localized fields','blocker');
      continue;
    }
    if(key==='gallery'){
      if(!Array.isArray(value)||value.some(v=>!v||typeof v!=='object'))issue(key,'Invalid gallery','Supply media assignments','blocker');
      continue;
    }
    if(key==='translations'||key==='priceList')continue;
    if(key==='promotion'){
      if(!value||typeof value!=='object'||Object.keys(value).some(k=>!['variant','amount','start','end'].includes(k))||
        !/^variant_[a-zA-Z0-9]+$/.test(value.variant)||!Number.isSafeInteger(value.amount)||value.amount<=0||
        value.amount>1000000000||!(Date.parse(value.end)>Date.parse(value.start)))
        issue(key,'Invalid price window','Provide a variant, USD cents and start before end','blocker');
      continue;
    }
    if(key==='prices'){
      const error=priceError(value);
      if(error)issue(key,error,'Correct the pricing rows','blocker');
      continue;
    }
    if(key==='variants'){
      const error=matrixError(value);
      if(error)issue(key,error,'Correct the variant matrix','blocker');
      continue;
    }
    const number=['width','height','length','weight','cost'].includes(key);
    const limit=Object.hasOwn(groups.Content,key)||key==='attributes'?4000:key==='meta'?320:160;
    if(!Object.hasOwn(permissions,key) || (number ? !Number.isSafeInteger(value)||value<(key==='cost'?0:1) :
      typeof value!=='string'||!value.trim()||value.length>limit||/[<>\x00-\x08\x0b-\x1f]/.test(value))){
      issue(key,'Invalid field','Use plain text or a supported integer','blocker');
      continue;
    }
    if(key==='description'){
      let level=1;
      for(const line of value.split('\n')){
        const heading=line.match(/^(#+)\s/);
        if(!heading)continue;
        const depth=heading[1].length;
        if(depth<2||depth>level+1||depth>6)issue(key,'Heading hierarchy','Begin with H2 and avoid skipped levels','blocker');
        level=depth;
      }
    }
    if(key==='slug'&&!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(value))issue(key,'Invalid handle','Use lowercase letters, digits and hyphens','blocker');
    if(Object.hasOwn(choices,key)&&!choices[key].includes(value))issue(key,'Invalid policy','Choose a supported value','blocker');
    if(key==='attributes'){
      const names=new Set();
      for(const line of value.split('\n')){
        const [name,type,raw,...extra]=line.split('|').map(v=>v.trim());
        if(!name||names.has(name.toLowerCase())||!raw||extra.length||
          !(type==='text'||type==='number'&&Number.isFinite(Number(raw))||type==='boolean'&&['true','false'].includes(raw)))
          issue(key,'Invalid attribute','Use a unique name and a matching typed value','blocker');
        names.add(name.toLowerCase());
      }
    }
  }
  const {title,description}=resolveMetadata(fields);
  if(!title)issue('name','Title unresolved','Enter the product name','blocker');
  if(!description)issue('summary','Description unresolved','Add a short factual summary','blocker');
  for(const key of ['topic','intent','slug','specs','delivery','returns'])if(!fields[key])issue(key,'Missing '+key,'Complete this field for review');
  if(title&&[...title].length>65)issue('title','Long search title','Review mobile truncation');
  if(description&&[...description].length>170)issue('meta','Long search description','Check the search preview');
  const copy=[fields.intro,fields.summary,fields.description,fields.specs,fields.features].filter(Boolean);
  const words=text=>String(text||'').normalize('NFKC').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const vocabulary=new Set(words([fields.name,...copy].join(' ')));
  if(fields.topic&&!words(fields.topic).some(t=>vocabulary.has(t)))
    issue('topic','Topic not reflected in visible copy','Review factual relevance to the intended audience');
  if(copy.length&&new Set(copy.map(v=>v.toLowerCase().trim())).size!==copy.length)
    issue('description','Repeated content sections','Use distinct, useful product information');
  if(!fields.compatibility)issue('compatibility','Compatibility not recorded','Document applicable compatibility');
  if(Array.isArray(fields.gallery)&&fields.gallery.some(g=>g&&g.role!=='decorative'&&/^(image|photo|picture|product|img[_ -]?\d+)$/i.test(g.alt)))
    issue('gallery','Generic alternative text','Describe the visible product or finish');
  return {title,description,issues};
}
