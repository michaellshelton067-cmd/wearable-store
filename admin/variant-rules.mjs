export function validGtin(value){
  if(typeof value!=='string'||!/^\d+$/.test(value)||![8,12,13,14].includes(value.length)||/^0+$/.test(value))return false;
  const sum=[...value].reverse().reduce((s,d,i)=>s+Number(d)*(i%2?3:1),0);
  return sum%10===0;
}
export function matrixError(rows){
  if(!Array.isArray(rows)||!rows.length||rows.length>100)return 'Supply 1 to 100 variants';
  const ids=new Set(),skus=new Set(),codes=new Set(),combinations=new Set();
  let axes;
  const text=v=>typeof v==='string'&&v.length<=80&&v.trim()===v&&v.length>0&&!/[<>\x00-\x1f]/.test(v);
  for(const row of rows){
    if(!row||typeof row!=='object'||Object.keys(row).some(k=>!['id','options','sku','gtin','mpn','retired','media','width','height','length','weight'].includes(k)))
      return 'Unexpected variant field';
    for(const k of ['width','height','length','weight'])if(row[k]!==undefined&&
      (!Number.isSafeInteger(row[k])||row[k]<1||row[k]>1000000))return 'Invalid dimension or weight';
    if(row.id!==undefined){
      if(!text(row.id)||ids.has(row.id))return 'Invalid variant ID';
      ids.add(row.id);
    }
    if(!text(row.sku)||!/^[A-Za-z0-9._-]+$/.test(row.sku)||skus.has(row.sku.toUpperCase()))return 'Invalid or duplicate SKU';
    skus.add(row.sku.toUpperCase());
    if(row.gtin!==undefined){
      if(!validGtin(row.gtin)||codes.has(row.gtin.padStart(14,'0')))return 'Invalid or duplicate GTIN';
      codes.add(row.gtin.padStart(14,'0'));
    }
    if(row.mpn!==undefined&&!text(row.mpn))return 'Invalid MPN';
    if(row.retired!==undefined&&typeof row.retired!=='boolean')return 'Invalid retirement';
    if(row.media!==undefined&&!['angled','overhead','detail'].includes(row.media))return 'Unsupported media';
    if(!row.options||typeof row.options!=='object'||Array.isArray(row.options))return 'Missing options';
    const keys=Object.keys(row.options).sort();
    if(!keys.length||keys.length>5||keys.some(k=>!text(k)||Object.hasOwn(Object.prototype,k)||!text(row.options[k])))
      return 'Invalid option';
    if(new Set(keys.map(k=>k.toLowerCase())).size!==keys.length)return 'Duplicate option';
    axes??=JSON.stringify(keys);
    if(axes!==JSON.stringify(keys))return 'Use the same option names for every variant';
    const combination=JSON.stringify(keys.map(k=>row.options[k].normalize('NFKC').toLowerCase()));
    if(combinations.has(combination))return 'Duplicate option combination';
    combinations.add(combination);
  }
}
