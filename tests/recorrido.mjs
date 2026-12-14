import assert from 'node:assert/strict';
import {Vector3} from '../public/vendor/three/build/three.module.min.js';
import {makeWalkLock} from '../public/recorrido.js';

for(const size of [1,.115]){
  const walk=makeWalkLock(size);
  const point=(x,y,z)=>new Vector3(x*size,y*size,z*size);
  const anchor=point(0,0,0);
  let now=0;
  function frame(eye,quality='NORMAL'){
    now+=100;
    return walk.frame(quality,eye,now);
  }
  function step(x,quality='NORMAL',mark=anchor){
    const eye=point(x,1.5,3);
    frame(eye,quality);
    return walk.observe(mark,eye,anchor,now);
  }
  for(let i=0;i<25;i++)step(i*.02,'LIMITED');
  assert.equal(walk.locked,false,'motion without tracking');
  for(let i=0;i<15;i++)step(0);
  assert.equal(walk.locked,false,'no parallax');
  for(let i=0;i<8;i++)step(.03*i,'NORMAL',point(.003*Math.sin(i),0,.008*Math.cos(i)));
  assert.ok(walk.locked,'consistent lateral movement');
  for(let i=0;i<=180;i++){
    const a=Math.PI*i/90;
    const eye=point(3*Math.sin(a)+.21,1.5,3*Math.cos(a));
    assert.equal(frame(eye),'walking','unseen print during orbit');
  }
  assert.equal(frame(point(.21,1.5,3),'LIMITED'),'uncertain');
  assert.equal(frame(point(.21,1.5,3)),'walking');
  for(let i=0;i<4;i++)frame(point(.21,1.5,3),'LIMITED');
  assert.equal(frame(point(.21,1.5,3),'LIMITED'),'recover');
  walk.reset();
  for(let i=0;i<10;i++)step(.025*i);
  assert.ok(walk.locked);
  const wrong=point(.35,0,0);
  assert.equal(step(.22,'NORMAL',wrong),undefined);
  step(.22);
  step(.22,'NORMAL',wrong);
  step(.22,'NORMAL',wrong);
  assert.equal(step(.22,'NORMAL',wrong),'recover','sustained drift');
  walk.reset();
  for(let i=0;i<10;i++)step(.025*i);
  assert.equal(frame(new Vector3(1,1,0)),'recover','sudden origin reset');
  walk.reset();
  assert.equal(walk.locked,false);
}
console.log('Recorridos de 360°, pérdida de posición y recuperación verificados en dos escalas.');
