import * as THREE from 'three';
import {makeBannerScanner} from './lona.js';

import {modelView} from './piedra.js';
import {layout,binaryOffset} from './tramos.js';

let asset, engine;
const order=[3,2,1,0,4];
const tops=order.map(index=>{
  const position=layout.meshes[index].primitives[0].attributes.POSITION;
  return layout.accessors[position].max[1];
});
async function stoneParser(){
  const {GLTFLoader}=await import('./vendor/three/examples/jsm/loaders/GLTFLoader.js');
  const loader=new GLTFLoader();
  loader.register(()=>({
    name:'TajinBlocks',
    loadBufferView(index){
      const view=layout.bufferViews[index];
      return modelView(binaryOffset+view.byteOffset,view.byteLength);
    }
  }));
  const gltf=await loader.parseAsync(JSON.stringify(layout),'');
  return gltf.parser;
}
export async function loadStone(onPart){
  if(!asset)asset=stoneParser();
  const current=asset;
  try{
    const parser=await current;
    for(const [i,index] of order.entries()){
      const mesh=await parser.getDependency('mesh',index);
      onPart?.(mesh,tops[0],tops[i+1]??0);
    }
  }catch(error){
    if(current===asset)asset=null;
    throw error;
  }
}
export function loadEngine() {
  if (engine) return engine;
  if (window.XR8) return Promise.resolve(window.XR8);
  window.THREE = THREE;
  engine = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    const timeout = setTimeout(() => finish(false), 60000);
    function finish(ok) {
      clearTimeout(timeout);
      window.removeEventListener('xrloaded', ready);
      if (ok) resolve(window.XR8);
      else {script.remove(); engine = null; reject(new Error('Motor de cámara sin cargar'))}
    }
    function ready() {finish(true)}
    window.addEventListener('xrloaded', ready, {once:true});
    script.onerror = () => finish(false);
    script.dataset.preloadChunks = 'slam';
    script.src = './vendor/xr/xr.js';
    document.head.append(script);
  });
  return engine;
}

const IMAGE_HOLD_MS = 850;
const WORLD_UP = new THREE.Vector3(0,1,0);
const X_AXIS = new THREE.Vector3(1,0,0);

// A flat banner determines heading. Gravity determines what is vertical.
function upright(rotation){
  const right=X_AXIS.clone().applyQuaternion(rotation);
  right.y=0;
  if(right.lengthSq()<.25)return null;
  right.normalize();
  const top=WORLD_UP.clone().cross(right);
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(right,top,WORLD_UP));
}
export function startWorld(xr, canvas, ui, mark = () => {}, worldTracking = false) {
  const anchor=new THREE.Group();
  const mount=new THREE.Group();
  // Target axes: +Y points to the printed top, +Z comes out of the paper.
  // Stone: +Y is up, -X is the face. Rotate the face toward the printed bottom.
  mount.rotation.order='XYZ';
  mount.rotation.set(Math.PI/2,Math.PI/2,0);
  anchor.add(mount);
  anchor.visible=false;
  const floor=new THREE.Plane();
  const normal=new THREE.Vector3();
  const duration=matchMedia('(prefers-reduced-motion: reduce)').matches?180:2400;
  const resources=new Set();
  let closed=false, active=false, lastFrame=0;
  const scanBanner=makeBannerScanner();
  let video=null, camera=null;
  let source=null, lastSeen=-Infinity;
  let calibration=null, ready=false;
  let aim=null, confirmedAt=-Infinity;
  let elapsed=0, height=0, limit=0, lightRig=null;
  const lift=new THREE.Group();
  const materials=new Map();
  mount.add(lift);
  function setStone(source,fullHeight,nextTop){
    if(closed)return;
    const mesh=source.clone();
    if(!materials.has(mesh.material)){
      const mat=mesh.material.clone();
      mat.clippingPlanes=[floor];
      materials.set(mesh.material,mat);resources.add(mat);
    }
    mesh.material=materials.get(mesh.material);
    lift.add(mesh);
    height=fullHeight;
    // The scanned strips overlap. Cap the lift below the highest vertex of
    // the next missing strip, so incomplete geometry never clears the floor.
    const fraction=1-(nextTop+.003)/(height+.01);
    limit=nextTop ? duration*(.5-Math.sin(Math.asin(1-2*fraction)/3)) : duration;
    if(lift.children.length===1){
      lift.position.y=-height-.01;
      mark('inicioCarga');
    }
    if(!nextTop)mark('modelo');
  }
  // Once calibrated, only the XR camera changes the view of this world point.
  // LIMITED can still supply orientation while the floor is out of frame.
  function anchored(){
    return worldTracking && ready;
  }
  function reposition(){
    if(closed || !anchored())return;
    ready=false;
    source=null;
    calibration=null;
    lastSeen=-Infinity;
    anchor.visible=false;
    ui('scan');
  }
  function updateFloor(){
    normal.set(0,0,1).applyQuaternion(anchor.quaternion);
    floor.setFromNormalAndCoplanarPoint(normal,anchor.position);
  }
  function place(pose){
    anchor.position.copy(pose.position);
    anchor.quaternion.copy(pose.rotation);
    updateFloor();
  }
  function measure(pose,now){
    const {position,rotation,id}=pose;
    if(![position.x,position.y,position.z,rotation.x,rotation.y,rotation.z,rotation.w].every(Number.isFinite)
        || rotation.lengthSq()<.01)return;
    rotation.normalize();
    if(worldTracking){
      const vertical=upright(rotation);
      if(!vertical)return;
      pose.rotation=vertical;
    }
    // Do not mix the two print layouts in a calibration.
    if(id!==source && now-lastSeen<IMAGE_HOLD_MS)return;
    const gap=now-lastSeen;
    if(gap>IMAGE_HOLD_MS){
      ready=false;
      anchor.visible=false;
      calibration=null;
    }
    // A single bad contour must not tip or teleport an already visible stone.
    // Persistent changes get a new calibration after the short hold expires.
    if(ready && (anchor.quaternion.angleTo(pose.rotation)>.45 ||
        anchor.position.distanceTo(position)>.48))return;
    // Admit a new location only after one exact 25-bit read. Subsequent
    // consistent frames may have a single noisy cell (e.g. a paper seam).
    const restart=!ready && (!calibration ||
      calibration.position.distanceTo(position)>.23 ||
      calibration.rotation.angleTo(pose.rotation)>.32);
    if(restart && !pose.exact)return;
    aim=pose.aim;
    source=id;
    lastSeen=now;
    mark('marca');
    if(!ready){
      if(restart){
        calibration={...pose,count:1,start:now};
        return;
      }
      calibration.count++;
      const weight=1/calibration.count;
      calibration.position.lerp(position,weight);
      calibration.rotation.slerp(pose.rotation,weight);
      if(calibration.count<3 || now-calibration.start<180)return;
      place(calibration);
      ready=true;
      confirmedAt=now;
      calibration=null;
      lastFrame=now;
      return;
    }
    // With only image tracking the phone can still move. Smooth small
    // corrections, but follow a deliberate change of viewpoint promptly.
    const distance=anchor.position.distanceTo(position);
    const angle=anchor.quaternion.angleTo(pose.rotation);
    const weight=1-Math.exp(-Math.min(gap,150)/(distance>.08?65:220));
    if(distance>.01)anchor.position.lerp(position,weight);
    if(angle>.035)anchor.quaternion.slerp(pose.rotation,weight*(1-.035/angle));
    updateFloor();
  }
  function start(){
    if(closed)return;
    const {scene,renderer}=xr.Threejs.xrScene();
    camera=xr.Threejs.xrScene().camera;
    renderer.localClippingEnabled=true;
    scene.add(anchor);
    lightRig=new THREE.Group();
    const key=new THREE.DirectionalLight(0xfff1d8,2.15);
    key.position.set(-2.8,3,3);
    lightRig.add(new THREE.HemisphereLight(0xf5f5e5,0x8f9385,1.85),key);
    scene.add(lightRig);
    active=true;mark('inicio');ui('scan');
  }
  function update(){
    if(closed || !active)return;
    const now=performance.now();
    if(!anchored()){
      const tag=video && camera && scanBanner(video,camera,canvas,now);
      if(tag)measure(tag,now);
      if(now-lastSeen>IMAGE_HOLD_MS){
        if(source!==null)ui('lost');
        ready=false;anchor.visible=false;calibration=null;source=null;
        return;
      }
      if(!ready){
        if(now-lastSeen>350)ui('scan');
        else ui('steady',aim);
        return;
      }
    }
    // Flash the confirmation once per calibration. Never leave a marker
    // stuck to the screen when the visitor moves the phone for the photo.
    const confirmed=now-confirmedAt<1050 ? aim : null;
    if(!height){lastFrame=now;ui('waitingStone',confirmed);return}
    // Ease towards the safe limit on a slow link, then resume smoothly.
    const dt=Math.min(100,Math.max(0,now-lastFrame));
    const step=limit===duration ? dt : (limit-elapsed)*(1-Math.exp(-dt/1350));
    elapsed=Math.min(limit,elapsed+Math.min(dt,step));
    lastFrame=now;
    const t=elapsed/duration;
    lift.position.y=-(height+.01)*(1-t*t*(3-2*t));
    anchor.visible=true;
    ui(t===1?'placed':'rise',confirmed);
  }
  xr.XrController.configure({scale:worldTracking?'absolute':'responsive',disableWorldTracking:!worldTracking});
  const modules=[xr.GlTextureRenderer.pipelineModule(),xr.Threejs.pipelineModule(),xr.XrController.pipelineModule(),
    xr.CanvasScreenshot.pipelineModule(),{
      name:'monolito',onAttach:args=>{video=args.video},onStart:start,onUpdate:update,
      onException:error=>{console.warn('Seguimiento:',String(error));if(!closed)ui('error')},
      onCameraStatusChange:({status})=>{if(status==='failed'&&!closed)ui('error')}
    }];
  function resize(){
    const ratio=Math.min(devicePixelRatio,1.5,1440/Math.max(innerWidth,innerHeight));
    canvas.width=Math.round(innerWidth*ratio);
    canvas.height=Math.round(innerHeight*ratio);
  }
  function stop(){
    if(closed)return;closed=true;
    window.removeEventListener('resize',resize);
    try{xr.stop()}finally{
      xr.removeCameraPipelineModules(modules.map(m=>m.name));
      anchor.removeFromParent();lightRig?.removeFromParent();
      resources.forEach(mat=>mat.dispose());canvas.hidden=true;
    }
  }
  async function photo(){
    if(!anchor.visible || elapsed<duration || (!anchored() && performance.now()-lastSeen>IMAGE_HOLD_MS))throw new Error('Encuadra la señal');
    const jpeg=await xr.CanvasScreenshot.takeScreenshot();
    if(closed)throw new Error('La cámara se ha cerrado');
    return 'data:image/jpeg;base64,'+jpeg;
  }
  canvas.hidden=false;resize();window.addEventListener('resize',resize);
  xr.addCameraPipelineModules(modules);
  try{
    const run=xr.run({canvas,allowedDevices:xr.XrConfig.device().MOBILE,cameraConfig:{direction:xr.XrConfig.camera().BACK}});
    run?.catch?.(()=>{if(!closed)ui('error')});
  }catch(error){stop();throw error}
  return {stop,setStone,photo,reposition};
}
