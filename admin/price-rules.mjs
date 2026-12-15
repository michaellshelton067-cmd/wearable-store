const digits=new Map([['USD',2],['GBP',2],['EUR',2],['CAD',2],['JPY',0],['KWD',3]]);
export function minorUnits(value,currency){
  const precision=digits.get(currency);
  const [whole,fraction='']=String(value).split('.');
  if(precision===undefined||!/^\d+(\.\d+)?$/.test(String(value))||fraction.length>precision)return null;
  const amount=Number(whole+fraction.padEnd(precision,'0'));
  return Number.isSafeInteger(amount)&&amount<=1000000000?amount:null;
}
export function priceError(rows){
  if(!Array.isArray(rows)||!rows.length||rows.length>100)return 'Invalid pricing rows';
  const seen=new Set();
  const valid=n=>Number.isSafeInteger(n)&&n>=0&&n<=1000000000;
  for(const row of rows){
    if(!row||Object.keys(row).some(key=>!['id','currency','amount','compare','cost','region','list','free'].includes(key))||
      typeof row.id!=='string'||!/^variant_[a-zA-Z0-9]+$/.test(row.id)||!digits.has(row.currency)||
      !valid(row.amount)||row.cost!==undefined&&!valid(row.cost)||
      row.compare!==undefined&&(!valid(row.compare)||row.compare<row.amount))return 'Invalid minor units or comparison price';
    if(row.amount===0?row.free!==true:row.free!==undefined)return 'Zero requires an explicit free product decision';
    const key=JSON.stringify([row.id,row.currency,row.region,row.list]);
    if(seen.has(key))return 'Duplicate price scope';
    seen.add(key);
  }
}
