import test from 'node:test';
import assert from 'node:assert/strict';
import {parseGalleryPath,releasedGallery,mediaIndex} from '../src/product-gallery.mjs';
const snapshot={revision:4,fields:{gallery:[
 {asset:'private-primary',role:'primary',alt:'Front'},
 {asset:'private-s',role:'detail',alt:'Small side',variant:'var_small'},
 {asset:'private-l',role:'detail',alt:'Large side',variant:'var_large'},
 {asset:'private-decor',role:'decorative',alt:''}
]}};
const page={variants:[{productID:'var_small'}]};
test('gallery positions are release scoped and never expose source IDs',()=>{
 const gallery=releasedGallery(snapshot,page);
 assert.equal(gallery.selected.asset,'private-primary');
 assert.deepEqual(gallery.gallery,[{index:0,role:'primary',alt:'Front'},{index:1,role:'detail',alt:'Small side',variant:'var_small'},{index:3,role:'decorative',alt:''}]);
 assert.equal(releasedGallery(snapshot,page,{index:1,revision:4}).selected.asset,'private-s');
 for(const selection of [{index:2,revision:4},{index:1,revision:3},{index:999,revision:4}])assert.equal(releasedGallery(snapshot,page,selection),null);
});
test('gallery query accepts only a bounded position bound to exact release revision',()=>{
 const p='/en/products/band';
 assert.deepEqual(parseGalleryPath(p),{base:p,selection:null});
 assert.deepEqual(parseGalleryPath(p+'?media=0&revision=4'),{base:p,selection:{index:0,revision:4}});
 for(const query of ['?media=20&revision=4','?media=01&revision=4','?media=-1&revision=4','?media=0&revision=0','?media=0&revision=9007199254740993','?media=0&revision=4&asset=secret','?media=0&media=1&revision=4'])assert.equal(parseGalleryPath(p+query),null);
 for(const value of ['','-1','20','01','private-asset'])assert.equal(mediaIndex(value),null);
});
