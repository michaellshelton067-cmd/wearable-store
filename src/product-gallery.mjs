// Only active release pages may reference these positions. Source asset IDs stay server-side.
const mediaPattern=/^(0|[1-9][0-9]?)$/;
export function parseGalleryPath(path){
  const [base,query,...rest]=path.split('?');
  if(query===undefined)return {base,selection:null};
  if(rest.length||!/^media=(0|[1-9][0-9]?)&revision=[1-9][0-9]*$/.test(query))return null;
  const params=new URLSearchParams(query),index=Number(params.get('media')),revision=Number(params.get('revision'));
  return Number.isSafeInteger(revision)&&index<20?{base,selection:{index,revision}}:null;
}
export function releasedGallery(snapshot,page,selection=null){
  const assignments=snapshot.fields.gallery||[];
  const ids=new Set(page.variants.map(v=>v.productID));
  const visible=assignments.map((item,index)=>({...item,index})).filter(item=>!item.variant||ids.has(item.variant));
  const primary=visible.find(item=>item.role==='primary');
  const selected=selection?visible.find(item=>item.index===selection.index&&selection.revision===snapshot.revision):primary;
  if(selection&&!selected)return null;
  return {selected,gallery:visible.map(({index,role,alt,variant})=>({index,role,alt,...(variant?{variant}:{})})),
    primary:primary?.index??null};
}
export function mediaIndex(value){
  return typeof value==='string'&&mediaPattern.test(value)&&Number(value)<20?Number(value):null;
}
