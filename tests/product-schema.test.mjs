import test from 'node:test';
import assert from 'node:assert/strict';
import {productProjection,serializeSchema} from '../src/product-schema.mjs';

test('200 disposable schema projections preserve visible IDs and suppress unsupported offers',()=>{
  const start=performance.now();
  for(let i=0;i<200;i++){
    const page={path:'/en/products/t'+i,locale:'en',canonical:'https://store.internal/en/products/t'+i};
    const variant={id:'v'+i,sku:'tea-'+i,gtin:'4006381333931',options:{Size:'100g'}};
    const price={id:variant.id,currency:'USD',amount:1234};
    const row={id:'tea'+i,status:'active',fields:{name:'Tea </script>',summary:'A & B',
      variants:[variant,{id:'other'+i,sku:'other',options:{Size:'200g'}}],prices:[price]},
      pricing:{prices:[price]},inventory:{items:[{id:variant.id,sku:variant.sku,available:i}]}};
    const preview=productProjection(row,page);
    assert.ok(!preview.variants[0].offers);
    const result=productProjection(row,page,{verified:true,name:'Test seller'});
    const text=serializeSchema(result.schema);
    assert.doesNotMatch(text,/<|aggregateRating|review/);
    const [group,crumbs]=JSON.parse(text)['@graph'];
    assert.equal(group.name,result.name);
    assert.equal(group.hasVariant[0].gtin13,variant.gtin);
    assert.equal(group.hasVariant[0].productID,variant.id);
    assert.equal(group.hasVariant[0].offers.price,'12.34');
    assert.equal(group.hasVariant[0].offers.availability,'https://schema.org/'+(i?'InStock':'OutOfStock'));
    assert.ok(!group.hasVariant[1].offers);
    assert.equal(crumbs.itemListElement[1].item,page.canonical);
    row.inventory=null;
    assert.ok(!productProjection(row,page,{verified:true,name:'Test seller'}).variants[0].offers);
  }
  console.log('Schema checks ms',Math.round(performance.now()-start));
});
