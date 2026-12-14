import assert from 'node:assert/strict';
import {Vector3} from '../public/vendor/three/build/three.module.min.js';
import {makePositionFilter} from '../public/seguimiento.js';

for(const diameter of [1,.115]){
  const filter=makePositionFilter(), eye=new Vector3();
  const base=new Vector3(0,-1.5,-3).multiplyScalar(diameter);
  const anchor=base.clone();
  let now=0;
  function frame(point){
    if(point)filter.observe(anchor,eye,point,now);
    for(let i=0;i<5;i++)filter.step(anchor,now+=20);
  }
  for(let i=0;i<80;i++){
    const noise=new Vector3(.015*Math.sin(i),.006*Math.cos(i),.024*Math.sin(i/3));
    frame(base.clone().addScaledVector(noise,diameter));
  }
  assert.ok(anchor.equals(base),'stationary camera must not oscillate');
  const offset=base.clone().addScaledVector(new Vector3(.52,0,-.7),diameter);
  frame(offset);
  frame(base);
  assert.ok(anchor.equals(base),'one bad frame must not move the stone');
  for(let i=0;i<12;i++)frame(offset);
  assert.ok(anchor.distanceTo(offset)<.03*diameter,'follow lateral and depth changes');
  for(let i=0;i<10;i++)frame();
  const held=anchor.clone();
  for(let i=0;i<100;i++)frame();
  assert.ok(held.equals(anchor),'hold the corrected point when the marker leaves');
  frame(base);
  assert.ok(anchor.equals(held),'require confirmation on re-entry');
  for(let i=0;i<10;i++)frame(base);
  assert.ok(anchor.distanceTo(base)<.03*diameter,'return to the visible marker');
  filter.reset();
  frame(offset);
  assert.ok(anchor.distanceTo(base)<.03*diameter);
}
console.log('Ambas escalas, ruido, desplazamiento, pérdida y recuperación verificados.');
