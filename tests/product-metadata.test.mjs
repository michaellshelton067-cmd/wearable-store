import test from 'node:test';
import assert from 'node:assert/strict';
import {renderedMetadata,overlap} from '../src/product-metadata.mjs';
import {searchPreview,resolveMetadata} from '../admin/product-metadata.mjs';

test('draft metadata server head escapes resolved overrides and matches short preview',()=>{
  const fields={name:'A & B',title:'Tea & "herbs"',description:'Brew & enjoy',socialTitle:'Tea time'};
  assert.equal(resolveMetadata(fields).inheritedTitle,'A & B');
  assert.deepEqual(searchPreview(fields,'mobile'),{title:fields.title,description:fields.description});
  const html=renderedMetadata(fields);
  assert.match(html,/Tea &amp; &quot;herbs&quot;/);
  assert.match(html,/Brew &amp; enjoy/);
  assert.match(html,/og:title" content="Tea time"/);
  assert.ok(!renderedMetadata({title:'</title><script>'}).includes('<script>'));
  assert.match(html,/noindex/);
});
test('normalized resolved copies and topics are warnings without leaking other product IDs',()=>{
  const issues=overlap({name:'Tea',description:'Loose leaf',topic:'tea'},[{title:'TEA ',description:' loose  leaf ',topic:'Tea'}]);
  assert.equal(issues.length,4);
  assert.ok(issues.every(i=>i.severity==='warning'&&i.evidence.length===64));
});
