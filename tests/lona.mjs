import assert from 'node:assert/strict';
import {Detector} from '../public/vendor/aruco/detector.js';

const detector=new Detector({dictionaryName:'TAJIN'});
const size=160;
function scan(code,turns=0,seam=false){
  const data=new Uint8ClampedArray(size*size*4);
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const row=Math.floor((y-24)/16)-1,col=Math.floor((x-24)/16)-1;
    const outside=row < -1 || row > 5 || col < -1 || col > 5;
    const inside=row>=0 && row<5 && col>=0 && col<5;
    const white=outside || (inside && (code >> (24-row*5-col) & 1)) || (seam && x===80);
    let u=x,v=y;
    for(let i=0;i<turns;i++)[u,v]=[size-1-v,u];
    const index=4*(v*size+u);
    data.fill(white ? (x<72 ? 130 : 245) : 20,index,index+3);
    data[index+3]=255;
  }
  return detector.detect({data,width:size,height:size});
}

for(const [id,code] of [0xad36b9,0x7287d3].entries()){
  const corners=[[24,24],[135,24],[135,135],[24,135]];
  for(let turns=0;turns<4;turns++){
    const tags=scan(code,turns,true);
    assert.equal(tags.length,1);
    assert.equal(tags[0].id,id);
    assert.equal(tags[0].hammingDistance,0);
    const {x,y}=tags[0].corners[0];
    assert.deepEqual([x,y],corners[turns]);
  }
  assert.equal(scan(code^1)[0].hammingDistance,1);
  assert.equal(scan(code^3).length,0);
}
for(const other of [0,0x1ffffff,0x1555555,0xabc123])assert.equal(scan(other).length,0);
console.log('Ambas lonas, orientación, sombra, unión de papel y códigos ajenos verificados.');
