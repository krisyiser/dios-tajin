import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {blocks} from '../public/bloques.js';
import {layout,binaryOffset} from '../public/tramos.js';
const root=new URL('../public/',import.meta.url);
const original=await readFile(new URL('monolito-surcos.glb',root));
const requests=[];
let fail=false;
globalThis.fetch=async path=>{
  requests.push(path);
  if(fail && path.endsWith('.bin'))return new Response('missing',{status:404});
  return new Response(await readFile(new URL(path,root)));
};
const loader=await import('../public/piedra.js');
const [a,b]=await Promise.all([loader.modelBytes(),loader.modelBytes()]);
assert.equal(a,b);
assert.equal(requests.length,blocks.length);
assert.ok(requests.every(path=>path.endsWith('.bin')));
assert.ok(original.equals(Buffer.from(a)));
for(const {byteOffset,byteLength} of layout.bufferViews){
  const start=binaryOffset+byteOffset;
  const view=await loader.modelView(start,byteLength);
  assert.ok(original.subarray(start,start+byteLength).equals(Buffer.from(view)));
}
fail=true;
const retry=await import('../public/piedra.js?fallback');
assert.ok(original.equals(Buffer.from(await retry.modelBytes())));
assert.equal(requests.at(-1),'./monolito-surcos.glb');
console.log('Reconstrucción exacta, una sola descarga y recuperación verificadas.');
