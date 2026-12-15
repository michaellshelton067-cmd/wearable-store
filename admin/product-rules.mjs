import {priceError} from './price-rules.mjs';
import {matrixError} from './variant-rules.mjs';
export const groups={
  General:{name:'Name / H1',slug:'Handle',brand:'Brand',vendor:'Vendor',category:'Category',collections:'Collections',tags:'Tags',type:'Physical product type'},
  Content:{summary:'Short description',intro:'Introduction',features:'Features',description:'Description',specs:'Specifications',box:'Box contents',compatibility:'Compatibility',sizing:'Sizing',delivery:'Delivery',returns:'Warranty and returns',faq:'FAQ',comparison:'Comparison'},
  Shipping:{width:'Width (mm)',height:'Height (mm)',length:'Length (mm)',weight:'Weight (g)',shipping:'Shipping profile'},
  Attributes:{attributes:'Typed attributes (one name|type|value per line, type text, number or boolean)'},
  SEO:{topic:'Primary topic',secondary:'Secondary topics',intent:'Search intent',title:'Title override',meta:'Description override'}
};
export const permissions={
  ...Object.fromEntries(Object.entries(groups).flatMap(([group,items])=>Object.keys(items).map(key=>[key,
    ({General:'commerce',Content:'content',Shipping:'commerce',Attributes:'commerce',SEO:'seo'})[group]]))),
  gallery:'media',prices:'price',variants:'commerce',category:'merchandise',collections:'merchandise',tags:'merchandise',alt:'media',cost:'price'
};
export function inspect(fields){
  const issues=[];
  function issue(field,reason,remedy,severity='warning'){
    issues.push({version:1,field,reason,remedy,severity,owner:permissions[field],evidence:String(fields[field]??'').length});
  }
  for(const [key,value] of Object.entries(fields)){
    if(key==='gallery')continue;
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
    if(key==='slug'&&!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(value))issue(key,'Invalid handle','Use lowercase letters, digits and hyphens','blocker');
    if(key==='intent'&&!['transactional','commercial','informational'].includes(value))issue(key,'Invalid intent','Choose a search intent','blocker');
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
  const title=fields.title||fields.name,description=fields.meta||fields.summary||fields.description;
  if(!title)issue('name','Title unresolved','Enter the product name','blocker');
  if(!description)issue('summary','Description unresolved','Add a short factual summary','blocker');
  for(const key of ['topic','intent','slug','specs','delivery','returns'])if(!fields[key])issue(key,'Missing '+key,'Complete this field for review');
  return {title,description,issues};
}
