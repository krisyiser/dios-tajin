import * as THREE from 'three';
import {Detector} from './vendor/aruco/detector.js';

// Coordinates are metres on the final 1000 mm banner, oriented with print top at +Y.
// Order matches the TAJIN dictionary. The first print has an off-centre tag.
const PRINTS = [
  {side:.434, center:new THREE.Vector3(.173,-.003,0)},
  {side:.630, center:new THREE.Vector3()}
];

export function bannerPose(corners, camera, viewport, videoSize, id=0, diameter=1){
  const print=PRINTS[id];
  if(!print)return;
  // Match the centered cover crop used by the engine to display the camera feed.
  const cover=Math.max(viewport.width/videoSize.width,viewport.height/videoSize.height);
  const proj=camera.projectionMatrix.elements;
  const rays=corners.map(({x,y})=>{
    const nx=2*(x/videoSize.width-.5)*videoSize.width*cover/viewport.width;
    const ny=-2*(y/videoSize.height-.5)*videoSize.height*cover/viewport.height;
    return new THREE.Vector3((nx+proj[8])/proj[0],(ny+proj[9])/proj[5],-1);
  });
  // Opposite corners of a square have the same midpoint in 3D. Solve the
  // relative depth of each ray, then recover the metric distance from the print.
  const [a,b,c,d]=rays;
  const system=new THREE.Matrix3().set(b.x,-c.x,d.x,b.y,-c.y,d.y,b.z,-c.z,d.z);
  if(Math.abs(system.determinant())<1e-7)return;
  const depths=a.clone().applyMatrix3(system.invert());
  if(Math.min(depths.x,depths.y,depths.z)<=0)return;
  b.multiplyScalar(depths.x);c.multiplyScalar(depths.y);d.multiplyScalar(depths.z);
  const right=b.clone().sub(a).add(c).sub(d).multiplyScalar(.5);
  const up=a.clone().sub(d).add(b).sub(c).multiplyScalar(.5);
  const position=a.clone().add(b).add(c).add(d).multiplyScalar(.25);
  // Project the tag centre before applying the offset of the original print.
  // Normalized coordinates match the same cover crop as the displayed video.
  const centre=position.clone().applyMatrix4(camera.projectionMatrix);
  const aim={x:(1+centre.x)/2,y:(1-centre.y)/2};
  // The phone may capture a wider image than the visitor actually sees.
  if(aim.x<0 || aim.x>1 || aim.y<0 || aim.y>1)return;
  const view=position.clone().normalize();
  // Depth from the four corners alone amplifies pixel rounding at a distance.
  // Fit equal, perpendicular edges in the plane tangent to the viewing ray.
  // The longer principal axis of their projection retains the true side length.
  const depthX=right.dot(view),depthY=up.dot(view);
  right.addScaledVector(view,-depthX);
  up.addScaledVector(view,-depthY);
  const xx=right.lengthSq(),yy=up.lengthSq(),xy=right.dot(up);
  const sideSquared=(xx+yy+Math.hypot(xx-yy,2*xy))/2;
  if(!Number.isFinite(sideSquared) || sideSquared<=0)return;
  const metric=diameter*print.side/Math.sqrt(sideSquared);
  position.multiplyScalar(metric);
  if(position.z>-.15*diameter || position.z<-10*diameter)return;
  // The two possible tilts mirror one another. Use the measured perspective
  // only to choose the sign, and recover the magnitude from the square.
  let dx=Math.sqrt(Math.max(0,sideSquared-xx));
  let dy=Math.sqrt(Math.max(0,sideSquared-yy));
  if(xy>0)dy=-dy;
  if(dx*depthX+dy*depthY<0){dx=-dx;dy=-dy}
  right.addScaledVector(view,dx).normalize();
  up.addScaledVector(view,dy).normalize();
  const normal=new THREE.Vector3().crossVectors(right,up).normalize();
  up.crossVectors(normal,right);
  const rotation=new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(right,up,normal));
  position.add(print.center.clone().multiplyScalar(diameter).applyQuaternion(rotation));
  camera.updateMatrixWorld();
  position.applyMatrix4(camera.matrixWorld);
  rotation.premultiply(camera.getWorldQuaternion(new THREE.Quaternion()));
  return {position,rotation,aim};
}

export function makeBannerScanner(diameter=1){
  const detector=new Detector({dictionaryName:'TAJIN'});
  const buffer=document.createElement('canvas');
  const ctx=buffer.getContext('2d',{willReadFrequently:true});
  let nextScan=0,lastVideoTime=-1;
  return (video,camera,viewport,now)=>{
    if(!ctx || !video || video.readyState<2 || now<nextScan || video.currentTime===lastVideoTime)return;
    lastVideoTime=video.currentTime;nextScan=now+100;
    const scale=Math.min(1,720/Math.max(video.videoWidth,video.videoHeight));
    const width=Math.round(video.videoWidth*scale),height=Math.round(video.videoHeight*scale);
    if(width<1||height<1)return;
    if(buffer.width!==width||buffer.height!==height){buffer.width=width;buffer.height=height}
    ctx.drawImage(video,0,0,width,height);
    const tags=detector.detect(ctx.getImageData(0,0,width,height));
    if(tags.length!==1)return;
    const {corners,id,hammingDistance}=tags[0];
    const pose=bannerPose(corners,camera,viewport,buffer,id,diameter);
    if(pose)return {...pose,id,exact:hammingDistance===0};
  };
}
