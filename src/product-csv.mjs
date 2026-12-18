export const columns=['id','revision','name','brand','vendor','category','collections','summary','description','topic','secondary','intent','title','meta','socialTitle','socialDescription'];
const dangerous=/^[\s\uFEFF]*[=+@-]/;
export function csvText(rows){
  const quote=value=>{
    const text=String(value??'');
    return '"'+(dangerous.test(text)?"'":'')+text.replaceAll('"','""')+'"';
  };
  return [columns.join(','),...rows.map(row=>columns.map(k=>quote(row[k])).join(','))].join('\r\n');
}
export function csvRows(text,mapping={}){
  if(typeof text!=='string'||text.length>2000000)throw Error('CSV size');
  const rows=[];
  let row=[],value='',quoted=false,closed=false;
  for(let i=0;i<=text.length;i++){
    const char=text[i]??'\n';
    if(quoted){
      if(char!=='"')value+=char;
      else if(text[i+1]==='"'){value+='"';i++;}
      else{quoted=false;closed=true;}
    }else if(char===','||char==='\n'||char==='\r'){
      row.push(value);value='';closed=false;
      if(char!==','){
        if(row.some(Boolean))rows.push(row);
        row=[];
        if(char==='\r'&&text[i+1]==='\n')i++;
      }
    }else if(closed)throw Error('Invalid CSV');
    else if(char==='"'&&!value)quoted=true;
    else if(char==='"')throw Error('Invalid quote');
    else value+=char;
    if(rows.length>1001||row.length>columns.length)throw Error('Batch size');
  }
  if(quoted||rows.length<2)throw Error('Empty or unterminated CSV');
  const header=rows.shift().map(k=>Object.hasOwn(mapping,k)?mapping[k]:k.trim());
  if(new Set(header).size!==header.length||!header.includes('id')||!header.includes('revision')||
    !header.every(k=>columns.includes(k)))throw Error('Map unique supported columns including id and revision');
  return rows.map(row=>{
    if(row.length!==header.length||row.some(cell=>dangerous.test(cell)))return {error:'Unsafe or malformed row'};
    const {id,revision,...patch}=Object.fromEntries(header.map((k,i)=>[k,row[i]]));
    for(const k of Object.keys(patch))if(!patch[k])delete patch[k];
    return {id,revision:/^\d+$/.test(revision)?Number(revision):null,patch};
  });
}
