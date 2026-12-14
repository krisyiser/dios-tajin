import {modelBytes,modelURL} from './piedra.js';

const $=id=>document.getElementById(id);
const preview=$('preview'), canvas=$('mundo'), object=$('pieza'), action=$('action');
const mobile=/Android|iPhone|iPad|iPod/i.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
let revision=0, mode, stream, world, phase, watchdog;
const guidance={
  opening:['Abriendo la cámara','Permite el acceso a la cámara trasera.'],
  loading:['Busca el cuadrado negro del piso','Encuádralo desde donde tomarás la foto.'],
  motion:['Mantén el monolito en su lugar','Activa el movimiento para mantener la pieza al levantar el celular.','Continuar'],
  steady:['Mantén el celular quieto','Estamos comprobando la posición de la marca.'],
  scan:['Apunta al cuadrado negro','Encuadra las cuatro esquinas hasta que la mira se ponga verde.'],
  waitingStone:['Marca reconocida','Cargando el monolito. Mantén la lona a la vista.'],
  rise:['El monolito está emergiendo','Mantén la cámara apuntando a la señal.'],
  placed:['Foto lista','Para rodear la pieza, mueve el celular despacio hacia un lado sin perder el cuadrado.','Tomar foto'],
  walking:['Recorrido listo','Puedes rodear la pieza aunque el cuadrado salga de la imagen.','Tomar foto'],
  uncertain:['Pausa un momento','Comprobando la posición del celular.'],
  recover:['Recupera la posición','Vuelve a encuadrar el mismo cuadrado para retomar el recorrido.'],
  framing:['Foto desde tu lugar','Para caminar, encuadra el cuadrado y espera a ver «Recorrido listo».','Tomar foto'],
  imageOnly:['Mantén la lona a la vista','Para sacar la lona del encuadre, permite el acceso al movimiento y vuelve a abrir la cámara.','Tomar foto'],
  lost:['Encuadra el cuadrado completo','Apunta de nuevo a la lona desde donde estás. La pieza volverá al centro.'],
  cameraDenied:['Permite el acceso a la cámara','Habilita la cámara en los permisos de este sitio y vuelve a intentarlo.','Reintentar'],
  noCamera:['Cámara no disponible','Abre el enlace en el navegador de tu celular o toca Objeto para explorar la pieza.','Reintentar'],
  error:['No se pudo iniciar la realidad aumentada','Prueba en Safari o Chrome desde tu celular. También puedes tocar Objeto.','Reintentar'],
  objectLoading:['Cargando el monolito','Preparando la vista en tres dimensiones.'],
  object:['Explora la pieza','Arrastra para girarla y pellizca para acercarte.'],
  desktop:['Explora la pieza','Arrastra para girarla. Abre el enlace en tu celular para verla en tu espacio.'],
  objectError:['No se pudo cargar la pieza','Comprueba la conexión y vuelve a intentarlo.','Reintentar']
};
const reticle=$('reticle');
const canReposition=state=>['placed','framing','walking'].includes(state);
function show(state,point){
  const searching=state==='scan'||state==='lost'||state==='recover';
  const checking=state==='steady';
  const confirmed=point && (state==='waitingStone'||state==='rise'||state==='placed'||state==='walking'||state==='imageOnly');
  const visible=!!(searching||checking||confirmed);
  if(reticle.hidden===visible)reticle.hidden=!visible;
  if(!reticle.hidden){
    const signal=confirmed?'locked':checking?'checking':'search';
    if(reticle.dataset.signal!==signal || (checking && point)){
      reticle.dataset.signal=signal;
      reticle.style.left=point ? (point.x*100)+'%' : '50%';
      reticle.style.top=point ? (point.y*100)+'%' : '50%';
    }
  }
  if(state===phase)return;
  phase=state;
  const [title,hint,label]=guidance[state];
  $('title').textContent=title;$('hint').textContent=hint;
  $('actions').hidden=!label;
  action.hidden=!label;action.textContent=label||'';
  $('reposition').hidden=!canReposition(state);
  document.body.dataset.phase=state;
}
function releasePreview(){
  stream?.getTracks().forEach(t=>t.stop());stream=null;preview.srcObject=null;
}
function leave(keepPhoto=false){
  ++revision;clearTimeout(watchdog);releasePreview();action.disabled=false;timingPanel.hidden=true;
  if(!keepPhoto)closePhoto();
  const previous=world;world=null;
  if(previous)previous.stop();
  canvas.hidden=true;preview.hidden=true;
}
function switchMode(next){
  leave();mode=next;
  document.body.dataset.mode=next;
  document.title='Dios Tajín · '+(next==='objeto'?'Objeto':'Cámara');
  $('bo').setAttribute('aria-pressed',next==='objeto');$('bc').setAttribute('aria-pressed',next==='camara');
  object.hidden=next!=='objeto';$('lights').hidden=next!=='objeto';
  return revision;
}
let viewerModule;
async function openObject(){
  const token=switchMode('objeto');
  show('objectLoading');
  try{
    if(!viewerModule)viewerModule=import('./model-viewer.min.js').catch(e=>{viewerModule=null;throw e});
    const [,url]=await Promise.all([viewerModule,modelURL()]);
    if(token!==revision)return;
    if(!object.src)object.src=url;
    if(object.loaded)show(mobile?'object':'desktop');
  }catch{if(token===revision)show('objectError')}
}
object.addEventListener('load',()=>{if(mode==='objeto')show(mobile?'object':'desktop')});
object.addEventListener('error',()=>{if(mode==='objeto')show('objectError')});
$('light').onchange=e=>{
  if(e.target.value)object.setAttribute('environment-image',e.target.value);
  else object.removeAttribute('environment-image');
};
const motionAPIs=[window.DeviceMotionEvent,window.DeviceOrientationEvent].filter(api=>typeof api?.requestPermission==='function');
let motionEnabled=motionAPIs.length?null:('DeviceMotionEvent' in window);
async function enableMotion(){
  const token=revision;
  action.disabled=true;
  try{
    const permissions=await Promise.all(motionAPIs.map(api=>api.requestPermission()));
    motionEnabled=permissions.every(permission=>permission==='granted');
  }catch{motionEnabled=false}
  if(token===revision){action.disabled=false;await track(token)}
}
let preparation;
function prepareTracking(){
  if(!preparation){
    // Start both engine requests before geometry can occupy the connection.
    for(const [file,rel] of [['xr.js','preload'],['xr-slam.js','modulepreload']]){
      const link=document.createElement('link');
      link.rel=rel;link.as='script';link.fetchPriority='high';
      link.href='./vendor/xr/'+file;
      document.head.append(link);
    }
    preparation=import('./mundo.js').then(async module=>{
      const xr=await module.loadEngine();
      return {module,xr};
    })
      .catch(error=>{preparation=null;throw error});
  }
  return preparation;
}
const timingPanel=$('timing');
const measure=new URLSearchParams(location.search).get('prueba')==='1';
function timer(){
  if(!measure)return ()=>{};
  const start=performance.now();
  const labels={inicio:'Motor',marca:'Marca',inicioCarga:'Cima',modelo:'Completo',recorrido:'Recorrido'};
  const times=new Map();
  timingPanel.hidden=false;
  timingPanel.textContent='Medición iniciada tras los permisos';
  let tracking='sin datos';
  return (key,status)=>{
    if(key==='entorno'){
      const next=status==='NORMAL'?'normal':'limitado';
      if(next===tracking)return;
      tracking=next;
    }else{
      if(times.has(key))return;
      times.set(key,((performance.now()-start)/1000).toFixed(1)+' s');
    }
    timingPanel.textContent='Entorno '+tracking+' · '+Object.entries(labels).map(([k,label])=>label+' '+(times.get(k)??'…')).join(' · ');
  };
}
async function track(token){
  const useWorld=motionEnabled===true;
  const mark=timer();
  show('loading');
  try{
    const {module,xr}=await prepareTracking();
    if(token!==revision)return;
    releasePreview();
    // Release the preview camera before the tracking engine opens it on iOS.
    await new Promise(resolve=>setTimeout(resolve,300));
    if(token!==revision)return;
    const onState=(state,point)=>{
      if(token!==revision)return;
      clearTimeout(watchdog);
      if(state==='error'){
        queueMicrotask(()=>{
          if(token!==revision)return;
          leave();
          if(useWorld){motionEnabled=false;void openCamera()}else show('error');
        });return;
      }
      preview.hidden=true;
      show(state==='placed' && !useWorld?'imageOnly':state,point);
    };
    watchdog=setTimeout(()=>onState('error'),35000);
    const session=module.startWorld(xr,canvas,onState,mark,useWorld,diameter);
    world=session;
    await module.loadStone(session.setStone);
  }catch(error){
    console.warn('Preparación RA:',String(error));
    if(token===revision){leave();show('error')}
  }
}
async function openCamera(){
  if($('tableTest').open)return;
  const token=switchMode('camara');show('opening');
  if(!mobile){show('noCamera');return}
  if(!navigator.mediaDevices?.getUserMedia){show('noCamera');return}
  // Warm the tracking engine while the visitor grants camera access.
  void prepareTracking().catch(()=>{});
  void modelBytes().catch(()=>{});
  try{
    const capture=await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:{ideal:'environment'},width:{ideal:1280},height:{ideal:720}}});
    if(token!==revision){capture.getTracks().forEach(t=>t.stop());return}
    // Decode the shared model while the motion permission is pending.
    void import('./mundo.js').then(module=>module.loadStone()).catch(()=>{});
    stream=capture;preview.srcObject=capture;preview.hidden=false;
    await preview.play().catch(()=>{});
    if(token!==revision)return;
    if(motionEnabled===null){show('motion');return}
    await track(token);
  }catch(e){
    if(token===revision){leave();show(e.name==='NotAllowedError'?'cameraDenied':'noCamera')}
  }
}
const photoDialog=$('photoDialog'),photoImage=$('photoImage');
function closePhoto(){
  if(photoDialog.open)photoDialog.close();
  photoImage.removeAttribute('src');$('downloadPhoto').removeAttribute('href');
}
$('closePhoto').onclick=closePhoto;
photoDialog.addEventListener('close',()=>{
  if(mode==='camara' && !world && !document.hidden && ['placed','framing','walking','imageOnly','lost','recover','uncertain'].includes(phase))openCamera();
});
async function takePhoto(){
  const token=revision;
  action.disabled=true;
  try{
    const url=await world.photo();
    if(token!==revision)return;
    photoImage.src=url;$('downloadPhoto').href=url;photoDialog.showModal();
  }catch{
    if(token===revision && (canReposition(phase)||phase==='imageOnly'))$('hint').textContent='No se pudo guardar la captura. Vuelve a tomar la foto.';
  }finally{if(token===revision)action.disabled=false}
}
$('bc').onclick=()=>{if(mode!=='camara')openCamera()};
$('bo').onclick=()=>{if(mode!=='objeto')openObject()};
$('reposition').onclick=()=>{
  if(canReposition(phase) && !action.disabled)world?.reposition();
};
action.onclick=()=>{
  if(phase==='motion'){enableMotion();return}
  if(canReposition(phase)||phase==='imageOnly'){takePhoto();return}
  if(phase==='objectError'){object.removeAttribute('src');openObject();return}
  if(['cameraDenied','noCamera','error'].includes(phase))openCamera();
};
window.addEventListener('pagehide',()=>leave(photoDialog.open));
window.addEventListener('pageshow',e=>{if(e.persisted&&!photoDialog.open)(mode==='objeto'?openObject:openCamera)()});
document.addEventListener('visibilitychange',()=>{
  if(mode!=='camara')return;
  if(document.hidden){leave(photoDialog.open);return}
  if(photoDialog.open)return;
  if(!['cameraDenied','noCamera','error'].includes(phase))openCamera();
});
let diameter=1;
const options=new URLSearchParams(location.search);
if(options.get('modo')==='objeto'||!mobile)openObject();
else if(options.get('mesa')==='1'){
  const dialog=$('tableTest');
  dialog.onclose=()=>{
    if(dialog.returnValue==='use')diameter=$('diameter').valueAsNumber/100;
    openCamera();
  };
  dialog.showModal();
}else openCamera();
