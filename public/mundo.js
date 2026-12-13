import * as THREE from 'three';
import {makeBannerScanner} from './lona.js';

let asset, engine;
export function loadStone() {
  if (!asset) asset = import('./vendor/three/examples/jsm/loaders/GLTFLoader.js').then(({GLTFLoader}) => new GLTFLoader().loadAsync('./monolito-surcos.glb')).then(gltf => gltf.scene).catch(e => {asset = null; throw e});
  return asset;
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

const TARGET = 'tajin-lona-100';
const PRINT_HEIGHT = 1; // The centered tracking crop spans the full metre of the banner.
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
export async function loadTarget(){
  const response=await fetch('./image-targets/tajin-lona-100.json');
  if(!response.ok)throw new Error('No se pudo cargar la señal');
  return response.json();
}

export function startWorld(xr, canvas, target, ui, mark = () => {}, worldTracking = false) {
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
  let video=null, camera=null, pendingImage=null;
  let source=null, lastSeen=-Infinity, locked=false, limitedSince=null;
  let calibration=null, lastNormal=false, ready=false;
  let elapsed=0, height=0, stone=null, lightRig=null;
  function setStone(source){
    if(closed || stone)return;
    stone=source.clone(true);
    const materials=new Map();
    stone.traverse(o=>{
      if(!o.isMesh)return;
      if(!materials.has(o.material)){
        const mat=o.material.clone();
        mat.clippingPlanes=[floor];
        materials.set(o.material,mat);resources.add(mat);
      }
      o.material=materials.get(o.material);
    });
    const bounds=new THREE.Box3().setFromObject(stone);
    height=bounds.max.y-bounds.min.y;
    stone.position.y-=bounds.min.y;
    const lift=new THREE.Group();
    lift.add(stone);mount.add(lift);
    lift.position.y=-height-.01;
    mark('modelo');
  }
  function observed({detail}){
    if(closed || locked || detail.name!==TARGET)return;
    const {position,rotation,scaledHeight,scale}=detail;
    if(!position || !rotation)return;
    pendingImage={
      position:new THREE.Vector3().copy(position),
      rotation:new THREE.Quaternion().copy(rotation),
      scale:scaledHeight*scale/PRINT_HEIGHT
    };
  }
  function lost({detail}){
    if(detail.name===TARGET)pendingImage=null;
  }
  function updateFloor(){
    normal.set(0,0,1).applyQuaternion(anchor.quaternion);
    floor.setFromNormalAndCoplanarPoint(normal,anchor.position);
  }
  function place(pose){
    anchor.position.copy(pose.position);
    anchor.quaternion.copy(pose.rotation);
    anchor.scale.setScalar(pose.scale);
    updateFloor();
  }
  function measure(pose,kind,now,spatial){
    const {position,rotation,scale}=pose;
    if(![position.x,position.y,position.z,rotation.x,rotation.y,rotation.z,rotation.w,scale].every(Number.isFinite)
        || scale<=0 || rotation.lengthSq()<.01)return;
    rotation.normalize();
    if(worldTracking){
      const vertical=upright(rotation);
      if(!vertical)return;
      pose.rotation=vertical;
    }
    // Keep one detector for the whole run of consistent observations.
    if(kind!==source && now-lastSeen<IMAGE_HOLD_MS)return;
    const gap=now-lastSeen;
    if(gap>IMAGE_HOLD_MS){
      ready=false;
      anchor.visible=false;
      calibration=null;
    }
    // A single bad contour must not tip or teleport an already visible stone.
    // Persistent changes get a new calibration after the short hold expires.
    if(ready && !spatial && (anchor.quaternion.angleTo(pose.rotation)>.45 ||
        anchor.position.distanceTo(position)>.48*scale ||
        Math.abs(scale/anchor.scale.x-1)>.2))return;
    source=kind;
    lastSeen=now;
    mark('marca');
    if(!ready || spatial){
      const restart=!calibration ||
        calibration.position.distanceTo(position)>.23*scale ||
        calibration.rotation.angleTo(pose.rotation)>.32 ||
        Math.abs(calibration.scale/scale-1)>.12;
      if(restart){
        calibration={...pose,count:1,start:now};
        return;
      }
      calibration.count++;
      const weight=1/calibration.count;
      calibration.position.lerp(position,weight);
      calibration.rotation.slerp(pose.rotation,weight);
      calibration.scale+=(scale-calibration.scale)*weight;
      if(calibration.count<3 || now-calibration.start<180)return;
      place(calibration);
      ready=true;locked=spatial;
      calibration=null;
      lastFrame=now;
      return;
    }
    // With only image tracking the phone can still move. Smooth small
    // corrections, but follow a deliberate change of viewpoint promptly.
    const distance=anchor.position.distanceTo(position)/scale;
    const angle=anchor.quaternion.angleTo(pose.rotation);
    const weight=1-Math.exp(-Math.min(gap,150)/(distance>.08?65:220));
    if(distance>.01)anchor.position.lerp(position,weight);
    if(angle>.035)anchor.quaternion.slerp(pose.rotation,weight*(1-.035/angle));
    if(Math.abs(scale/anchor.scale.x-1)>.02)anchor.scale.setScalar(anchor.scale.x+(scale-anchor.scale.x)*weight);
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
  function update({processCpuResult}={}){
    if(closed || !active)return;
    const now=performance.now();
    const spatial=worldTracking && processCpuResult?.reality?.trackingStatus==='NORMAL';
    if(spatial)limitedSince=null;
    else if(locked){
      limitedSince??=now;
      if(now-limitedSince>IMAGE_HOLD_MS){
        locked=false;
        ready=false;
        anchor.visible=false;
        source=null;
        lastSeen=-Infinity;
        limitedSince=null;
        ui('lost');
      }
    }
    if(!locked){
      if(lastNormal!==spatial)calibration=null;
      lastNormal=spatial;
      const image=pendingImage;
      pendingImage=null;
      const tag=video && camera && (source!=='image' || now-lastSeen>=IMAGE_HOLD_MS)
        ?scanBanner(video,camera,canvas,now):null;
      if(tag)measure({...tag,scale:1},'tag',now,spatial);
      else if(image)measure(image,'image',now,spatial);
      if(now-lastSeen>IMAGE_HOLD_MS){
        if(source)ui('lost');
        ready=false;anchor.visible=false;calibration=null;source=null;
        return;
      }
      if(!ready){ui('steady');return}
    }
    if(!stone){lastFrame=now;ui('waitingStone');return}
    elapsed=Math.min(duration,elapsed+Math.min(100,Math.max(0,now-lastFrame)));
    lastFrame=now;
    const t=elapsed/duration;
    stone.parent.position.y=-(height+.01)*(1-t*t*(3-2*t));
    anchor.visible=true;
    ui(t===1?'placed':'rise');
  }
  xr.XrController.configure({scale:worldTracking?'absolute':'responsive',disableWorldTracking:!worldTracking,imageTargetData:[target]});
  const modules=[xr.GlTextureRenderer.pipelineModule(),xr.Threejs.pipelineModule(),xr.XrController.pipelineModule(),
    xr.CanvasScreenshot.pipelineModule(),{
      name:'monolito',onAttach:args=>{video=args.video},onStart:start,onUpdate:update,
      listeners:[
        {event:'reality.imagefound',process:observed},
        {event:'reality.imageupdated',process:observed},
        {event:'reality.imagelost',process:lost}
      ],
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
    if(!anchor.visible || elapsed<duration || (!locked && performance.now()-lastSeen>IMAGE_HOLD_MS))throw new Error('Encuadra la señal');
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
  return {stop,setStone,photo};
}
