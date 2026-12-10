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

// Estimate a horizontal patch from tracked points around the central viewing ray.
// Require support in two directions so vertical edges cannot become a floor.
export function horizontalPatch(origin, direction, points) {
  if (direction.y > -.15 || !points?.length) return null;
  const candidates = [];
  for (const item of points) {
    const p = item.position;
    const t = (p.y - origin.y) / direction.y;
    if (!(t > .45 && t < 4.5 && origin.y-p.y > .16)) continue;
    const dx = p.x - (origin.x + t*direction.x);
    const dz = p.z - (origin.z + t*direction.z);
    if (dx*dx+dz*dz < .52**2) candidates.push(p);
  }
  candidates.sort((a,b) => a.y-b.y);
  let best = null, score = 0, end = 0;
  let sx=0, sz=0, xx=0, zz=0, xz=0;
  // Slide the height band once. Reusing sums keeps dense point clouds inexpensive.
  function accumulate(p, sign) {
    const x=p.x-origin.x, z=p.z-origin.z;
    sx+=sign*x; sz+=sign*z;
    xx+=sign*x*x; zz+=sign*z*z; xz+=sign*x*z;
  }
  for (let i=0; i<candidates.length; i++) {
    if(i) accumulate(candidates[i-1],-1);
    while(end<candidates.length && candidates[end].y-candidates[i].y<.065) {
      accumulate(candidates[end++],1);
    }
    const n=end-i;
    if(n<3 || n<=score) continue;
    const mx=sx/n, mz=sz/n;
    const vx=xx/n-mx*mx, vz=zz/n-mz*mz, cov=xz/n-mx*mz;
    if((vx+vz-Math.hypot(vx-vz,2*cov))*.5<.0012) continue;
    const y=candidates[(i+end-1)>>1].y;
    const t=(y-origin.y)/direction.y;
    const dx=t*direction.x, dz=t*direction.z;
    if(Math.hypot(dx-mx,dz-mz)>.35) continue;
    if(n===3){
      // A sparse map can corroborate the engine's ground plane only when
      // three separated landmarks enclose the reticle on that plane.
      const [a,b,c]=candidates.slice(i,end);
      if(Math.max(Math.abs(a.y),Math.abs(c.y))>.045 || c.y-a.y>.025)continue;
      const x=origin.x+dx, z=origin.z+dz;
      const side=(u,v)=>(v.x-u.x)*(z-u.z)-(v.z-u.z)*(x-u.x);
      const ab=side(a,b), bc=side(b,c), ca=side(c,a);
      if(!((ab>0 && bc>0 && ca>0)||(ab<0 && bc<0 && ca<0)))continue;
    }
    best=new THREE.Vector3(origin.x+dx,y,origin.z+dz);score=n;
  }
  return best;
}

export function startWorld(xr, canvas, ui, mark = () => {}) {
  let closed=false, placed=false, scene, camera, anchor, marker, shadow;
  let lastCheck=-Infinity, candidate=null, since=0, lastGood=0, progress=0, prevTime=0;
  const floor=new THREE.Plane(new THREE.Vector3(0,1,0),0);
  const reference=new THREE.Vector3();
  const duration=matchMedia('(prefers-reduced-motion: reduce)').matches?180:2400;
  let mesh=null, height=0, observations=0, scanningSince=0;
  const ray=new THREE.Raycaster();
  const centre=new THREE.Vector2(0,0);
  const resources=[];
  const group=new THREE.Group();
  group.visible=false;
  function setStone(stone){
    if(closed || mesh)return;
    mesh=stone.clone(true);
    const materialMap=new Map();
    mesh.traverse(o=>{
      if(!o.isMesh)return;
      if(!materialMap.has(o.material)){
        const mat=o.material.clone();mat.clippingPlanes=[floor];
        materialMap.set(o.material,mat);resources.push(mat);
      }
      o.material=materialMap.get(o.material);
    });
    height=new THREE.Box3().setFromObject(mesh).getSize(new THREE.Vector3()).y;
    mesh.position.y=-height-.012;
    group.add(mesh);
    prevTime=performance.now();
    mark('modelo');
  }
  function reset(){
    placed=false;candidate=null;observations=0;since=0;lastGood=0;lastCheck=-Infinity;scanningSince=performance.now();
    group.visible=false;if(shadow)shadow.visible=false;
    if(marker)marker.visible=false;
    ui('scan');
  }
  function init() {
    if(closed)return;
    const view=xr.Threejs.xrScene();scene=view.scene;camera=view.camera;
    view.renderer.localClippingEnabled=true;
    camera.position.set(0,1.5,0);
    xr.XrController.updateCameraProjectionMatrix({origin:camera.position,facing:camera.quaternion});
    anchor=new THREE.Group();scene.add(anchor);anchor.add(group);
    const light=new THREE.DirectionalLight(0xfff1d8,2.15);
    light.position.set(-2.8,4,2);
    anchor.add(new THREE.HemisphereLight(0xf5f5e5,0x8f9385,1.85),light);
    marker=new THREE.Mesh(new THREE.RingGeometry(.175,.184,64),new THREE.MeshBasicMaterial({color:0xc9f7d5,transparent:true,opacity:.92,depthWrite:false}));
    marker.rotation.x=-Math.PI/2;anchor.add(marker);
    const disk=document.createElement('canvas');disk.width=disk.height=96;
    const ctx=disk.getContext('2d'), grad=ctx.createRadialGradient(48,48,3,48,48,47);
    grad.addColorStop(0,'rgba(15,18,11,.62)');grad.addColorStop(1,'rgba(15,18,11,0)');
    ctx.fillStyle=grad;ctx.fillRect(0,0,96,96);
    const tex=new THREE.CanvasTexture(disk);
    shadow=new THREE.Mesh(new THREE.PlaneGeometry(.91,.87),new THREE.MeshBasicMaterial({map:tex,transparent:true,depthWrite:false}));
    shadow.rotation.x=-Math.PI/2;anchor.add(shadow);
    resources.push(marker.geometry,marker.material,shadow.geometry,shadow.material,tex);
    mark('inicio');reset();canvas.hidden=false;
  }
  function update({processCpuResult}) {
    if(closed || !camera)return;
    const now=performance.now(), reality=processCpuResult?.reality;
    if(reality?.trackingStatus!=='NORMAL') {
      marker.visible=false;group.visible=false;shadow.visible=false;candidate=null;prevTime=now;
      ui(placed?'lost':(now-scanningSince>1400?'scale':'scan'));return;
    }
    mark('seguimiento');
    if(placed){
      if(!mesh){ui('waitingStone');return}
      group.visible=shadow.visible=true;
      progress=Math.min(1,progress+Math.min(100,now-prevTime)/duration);
      prevTime=now;
      const eased=progress*progress*(3-2*progress);
      mesh.position.y=-(height+.012)*(1-eased);
      shadow.material.opacity=.15+.75*eased;
      ui(progress<1?'rise':'placed');return;
    }
    if(now-lastCheck<65)return;
    lastCheck=now;
    ray.setFromCamera(centre,camera);
    const hit=horizontalPatch(ray.ray.origin,ray.ray.direction,reality.worldPoints);
    if(!hit){
      if(now-lastGood>200){candidate=null;marker.visible=false;ui(now-scanningSince>4500?'texture':'scan')}
      return;
    }
    if(!candidate || now-lastGood>200 || reference.distanceTo(hit)>.115){
      reference.copy(hit);candidate=hit.clone();since=now;observations=1;
    }else{
      candidate.lerp(hit,.35);observations++;
    }
    lastGood=now;
    marker.position.copy(candidate);marker.position.y+=.004;marker.visible=true;ui('steady');
    if(now-since<360 || observations<4)return;
    mark('suelo');
    placed=true;prevTime=now;progress=0;marker.visible=false;
    group.position.copy(candidate);
    group.rotation.y=Math.atan2(camera.position.z-candidate.z,candidate.x-camera.position.x);
    floor.constant=-candidate.y;
    if(mesh)mesh.position.y=-height-.012;
    group.visible=Boolean(mesh);
    shadow.position.copy(candidate);shadow.position.y+=.002;shadow.visible=Boolean(mesh);ui(mesh?'rise':'waitingStone');
  }
  xr.XrController.configure({scale:'absolute',enableWorldPoints:true,disableWorldTracking:false});
  const modules=[xr.GlTextureRenderer.pipelineModule(),xr.Threejs.pipelineModule(),xr.XrController.pipelineModule()];

  modules.push({name:'monolito',onStart:init,onUpdate:update,onException:error=>{console.warn('Seguimiento:',String(error));if(!closed)ui('error')},onCameraStatusChange:({status})=>{if(status==='failed'&&!closed)ui('error')}});
  function stop(){
    if(closed)return;closed=true;
    window.removeEventListener('resize',resize);
    try{xr.stop()}finally{
      xr.removeCameraPipelineModules(modules.map(m=>m.name));
      anchor?.removeFromParent();resources.forEach(r=>r.dispose());canvas.hidden=true;
    }
  }
  function resize(){
    const ratio=Math.min(devicePixelRatio,1.5,1440/Math.max(innerWidth,innerHeight));
    canvas.width=Math.round(innerWidth*ratio);
    canvas.height=Math.round(innerHeight*ratio);
  }
  canvas.hidden=false;resize();window.addEventListener('resize',resize);
  xr.addCameraPipelineModules(modules);
  try {
    const run=xr.run({canvas,allowedDevices:xr.XrConfig.device().MOBILE,cameraConfig:{direction:xr.XrConfig.camera().BACK}});
    if(run?.catch)run.catch(error=>{console.warn('Sesión:',String(error));if(!closed)ui('error')});
  } catch(e){stop();throw e}
  return {stop,reset,setStone};
}
