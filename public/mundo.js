import * as THREE from 'three';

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

const TARGET = 'tajin-foto-v1';
const PRINT_HEIGHT = .24; // 240 mm from top to bottom of the printed frame.
export async function loadTarget(){
  const response=await fetch('./image-targets/tajin-foto-v1.json');
  if(!response.ok)throw new Error('No se pudo cargar la señal');
  return response.json();
}

export function startWorld(xr, canvas, target, ui, mark = () => {}) {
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
  let closed=false, active=false, recognized=false, seen=false, lastFrame=0;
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
    if(closed || detail.name!==TARGET)return;
    const {position:p,rotation:q,scaledHeight,scale}=detail;
    const unitsPerMeter=scaledHeight*scale/PRINT_HEIGHT;
    if(!p || !q || ![p.x,p.y,p.z,q.x,q.y,q.z,q.w,unitsPerMeter].every(Number.isFinite) || unitsPerMeter<=0)return;
    // All geometry, including the base, shares this one uniform metric transform.
    anchor.position.copy(p);
    anchor.quaternion.copy(q).normalize();
    anchor.scale.setScalar(unitsPerMeter);
    normal.set(0,0,1).applyQuaternion(anchor.quaternion);
    floor.setFromNormalAndCoplanarPoint(normal,anchor.position);
    if(!recognized)lastFrame=performance.now();
    recognized=true;seen=true;mark('marca');
  }
  function lost({detail}){
    if(closed || detail.name!==TARGET)return;
    recognized=false;anchor.visible=false;
    ui(seen?'lost':'scan');
  }
  function start(){
    if(closed)return;
    const {scene,renderer}=xr.Threejs.xrScene();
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
    if(closed || !active || !recognized)return;
    const now=performance.now();
    if(!stone){lastFrame=now;ui('waitingStone');return}
    elapsed=Math.min(duration,elapsed+Math.min(100,Math.max(0,now-lastFrame)));
    lastFrame=now;
    const t=elapsed/duration;
    stone.parent.position.y=-(height+.01)*(1-t*t*(3-2*t));
    anchor.visible=true;
    ui(t===1?'placed':'rise');
  }
  xr.XrController.configure({disableWorldTracking:true,imageTargetData:[target]});
  const modules=[xr.GlTextureRenderer.pipelineModule(),xr.Threejs.pipelineModule(),xr.XrController.pipelineModule(),
    xr.CanvasScreenshot.pipelineModule(),{
      name:'monolito',onStart:start,onUpdate:update,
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
    if(!recognized || elapsed<duration)throw new Error('Encuadra la señal');
    const jpeg=await xr.CanvasScreenshot.takeScreenshot();
    if(closed || !recognized)throw new Error('Vuelve a encuadrar la señal');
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
