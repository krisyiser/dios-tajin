import * as THREE from 'three';
import {Detector} from './vendor/aruco/detector.js';

// Coordinates are metres on the final 1000 mm banner, oriented with print top at +Y.
const SIDE = .434;
const TO_CENTER = new THREE.Vector3(.173,-.003,0);

export function bannerPose(corners, camera, viewport, videoSize){
  // Match the centered cover crop used by the engine to display the camera feed.
  const cover=Math.max(viewport.width/videoSize.width,viewport.height/videoSize.height);
  const proj=camera.projectionMatrix.elements;
  const rays=corners.map(({x,y})=>{
    const nx=2*(x/videoSize.width-.5)*videoSize.width*cover/viewport.width;
    const ny=-2*(y/videoSize.height-.5)*videoSize.height*cover/viewport.height;
    return new THREE.Vector3((nx+proj[8])/proj[0],(ny+proj[9])/proj[5],-1);
  });
  // Opposite corners of a square have the same midpoint in 3D. Solve the
  // relative depth of each ray, then recover the metric distance from SIDE.
  const [a,b,c,d]=rays;
  const system=new THREE.Matrix3().set(b.x,-c.x,d.x,b.y,-c.y,d.y,b.z,-c.z,d.z);
  if(Math.abs(system.determinant())<1e-7)return;
  const depths=a.clone().applyMatrix3(system.invert());
  if(Math.min(depths.x,depths.y,depths.z)<=0)return;
  b.multiplyScalar(depths.x);c.multiplyScalar(depths.y);d.multiplyScalar(depths.z);
  const right=b.clone().sub(a).add(c).sub(d).multiplyScalar(.5);
  const up=a.clone().sub(d).add(b).sub(c).multiplyScalar(.5);
  const width=right.length(),height=up.length();
  if(Math.abs(width/height-1)>.25)return;
  const metric=2*SIDE/(width+height);
  const position=a.clone().add(b).add(c).add(d).multiplyScalar(metric/4);
  if(!Number.isFinite(position.z) || position.z>-.15 || position.z<-10)return;
  right.normalize();up.normalize();
  if(Math.abs(right.dot(up))>.22)return;
  const normal=new THREE.Vector3().crossVectors(right,up).normalize();
  up.crossVectors(normal,right);
  const rotation=new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(right,up,normal));
  position.add(TO_CENTER.clone().applyQuaternion(rotation));
  camera.updateMatrixWorld();
  position.applyMatrix4(camera.matrixWorld);
  rotation.premultiply(camera.getWorldQuaternion(new THREE.Quaternion()));
  return {position,rotation};
}

export function makeBannerScanner(){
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
    if(tags.length===1)return bannerPose(tags[0].corners,camera,viewport,buffer);
  };
}
