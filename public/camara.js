const $=id=>document.getElementById(id);
const preview=$('preview'), canvas=$('mundo'), object=$('pieza'), action=$('action');
const mobile=/Android|iPhone|iPad|iPod/i.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
let revision=0, mode, stream, world, phase, watchdog, motionGranted=false;
const guidance={
  opening:['Abriendo la cámara','Permite el acceso a la cámara trasera.'],
  loading:['Apunta hacia el suelo','Busca una superficie plana, con textura y buena luz.'],
  motion:['Activa el seguimiento','Permite el movimiento del celular para ubicar la superficie.','Continuar'],
  scan:['Busca una superficie plana','Apunta al suelo y acerca y aleja el teléfono suavemente.'],
  scale:['Calibrando la distancia','Acerca el teléfono al suelo y vuelve a alejarlo, manteniendo la misma zona en la mira.'],
  texture:['Busca detalles en el suelo','Prueba sobre una junta, una grieta o una piedra que tenga contraste y buena luz.'],
  waitingStone:['Suelo confirmado','La posición está lista. El monolito aparecerá cuando termine de cargar.'],
  steady:['Superficie localizada','Mantén la mira quieta aquí un instante.'],
  rise:['El monolito está emergiendo','Mantén el celular apuntando a la base.'],
  placed:['Monolito del Dios Tajín','Muévete alrededor para descubrir sus relieves.','Colocar de nuevo'],
  lost:['Recuperando la posición','Apunta de nuevo al suelo alrededor del monolito.'],
  cameraDenied:['Permite el acceso a la cámara','Habilita la cámara en los permisos de este sitio y vuelve a intentarlo.','Reintentar'],
  noCamera:['Cámara no disponible','Abre el enlace en el navegador de tu celular o toca Objeto para explorar la pieza.','Reintentar'],
  deniedMotion:['Permite el acceso al movimiento','Revisa los permisos de movimiento del navegador y vuelve a intentarlo.','Reintentar'],
  error:['No se pudo iniciar la realidad aumentada','Prueba en Safari o Chrome desde tu celular. También puedes tocar Objeto.','Reintentar'],
  objectLoading:['Cargando el monolito','Preparando la vista en tres dimensiones.'],
  object:['Explora la pieza','Arrastra para girarla y pellizca para acercarte.'],
  desktop:['Explora la pieza','Arrastra para girarla. Abre el enlace en tu celular para verla en tu espacio.'],
  objectError:['No se pudo cargar la pieza','Comprueba la conexión y vuelve a intentarlo.','Reintentar']
};
function show(state){
  if(state===phase)return;
  phase=state;
  const [title,hint,label]=guidance[state];
  $('title').textContent=title;$('hint').textContent=hint;
  action.hidden=!label;action.textContent=label||'';
  $('reticle').hidden=!['scan','scale','texture','steady'].includes(state);
  $('reticle').classList.toggle('stable',state==='steady');
  document.body.dataset.phase=state;
}
function releasePreview(){
  stream?.getTracks().forEach(t=>t.stop());stream=null;preview.srcObject=null;
}
function leave(){
  ++revision;clearTimeout(watchdog);releasePreview();action.disabled=false;timingPanel.hidden=true;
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
    await viewerModule;
    if(token!==revision)return;
    if(!object.src)object.src='./monolito-surcos.glb';
    if(object.loaded)show(mobile?'object':'desktop');
  }catch{if(token===revision)show('objectError')}
}
object.addEventListener('load',()=>{if(mode==='objeto')show(mobile?'object':'desktop')});
object.addEventListener('error',()=>{if(mode==='objeto')show('objectError')});
$('light').onchange=e=>{
  if(e.target.value)object.setAttribute('environment-image',e.target.value);
  else object.removeAttribute('environment-image');
};
let preparation;
function prepareTracking(){
  if(!preparation){
    preparation=import('./mundo.js').then(async module=>({module,xr:await module.loadEngine()}))
      .catch(error=>{preparation=null;throw error});
  }
  return preparation;
}
const timingPanel=$('timing');
const measure=new URLSearchParams(location.search).get('prueba')==='1';
function timer(){
  if(!measure)return ()=>{};
  const start=performance.now();
  const labels={inicio:'Motor',seguimiento:'Seguimiento',suelo:'Suelo',modelo:'Modelo'};
  const times=new Map();
  timingPanel.hidden=false;
  timingPanel.textContent='Medición iniciada tras los permisos';
  return key=>{
    if(times.has(key))return;
    times.set(key,((performance.now()-start)/1000).toFixed(1)+' s');
    timingPanel.textContent=Object.entries(labels).map(([k,label])=>label+' '+(times.get(k)??'…')).join(' · ');
  };
}
async function track(token){
  const mark=timer();
  show('loading');
  try{
    const {module,xr}=await prepareTracking();
    if(token!==revision)return;
    releasePreview();
    // Release the preview camera before the tracking engine opens it on iOS.
    await new Promise(resolve=>setTimeout(resolve,300));
    if(token!==revision)return;
    const onState=state=>{
      if(token!==revision)return;
      clearTimeout(watchdog);
      if(state==='error'){
        queueMicrotask(()=>{if(token===revision){leave();show('error')}});return;
      }
      preview.hidden=true;show(state);
    };
    watchdog=setTimeout(()=>onState('error'),35000);
    const session=module.startWorld(xr,canvas,onState,mark);
    world=session;
    const stone=await module.loadStone();
    if(token===revision)session.setStone(stone);
  }catch(error){
    console.warn('Preparación RA:',String(error));
    if(token===revision){leave();show('error')}
  }
}
const motionAPIs=[window.DeviceMotionEvent,window.DeviceOrientationEvent].filter(api=>typeof api?.requestPermission==='function');
async function enableMotion(){
  const token=revision;
  action.disabled=true;
  // iOS requires both requests to originate in this button's click.
  try{
    const grants=await Promise.all(motionAPIs.map(api=>api.requestPermission()));
    if(token!==revision)return;
    if(!grants.every(p=>p==='granted')){leave();show('deniedMotion');return}
    motionGranted=true;action.disabled=false;await track(token);
  }catch{if(token===revision){leave();show('deniedMotion')}}
}
async function openCamera(){
  const token=switchMode('camara');show('opening');
  if(!mobile){show('noCamera');return}
  if(!navigator.mediaDevices?.getUserMedia){show('noCamera');return}
  // Warm the tracking engine while the visitor grants camera and motion access.
  void prepareTracking().catch(()=>{});
  try{
    const capture=await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:{ideal:'environment'},width:{ideal:1280},height:{ideal:720}}});
    if(token!==revision){capture.getTracks().forEach(t=>t.stop());return}
    stream=capture;preview.srcObject=capture;preview.hidden=false;
    await preview.play().catch(()=>{});
    if(token!==revision)return;
    if(motionAPIs.length&&!motionGranted){show('motion');return}
    await track(token);
  }catch(e){
    if(token===revision){leave();show(e.name==='NotAllowedError'?'cameraDenied':'noCamera')}
  }
}
$('bc').onclick=()=>{if(mode!=='camara')openCamera()};
$('bo').onclick=()=>{if(mode!=='objeto')openObject()};
action.onclick=()=>{
  if(phase==='motion'){enableMotion();return}
  if(phase==='placed'){world?.reset();return}
  if(phase==='objectError'){object.removeAttribute('src');openObject();return}
  openCamera();
};
window.addEventListener('pagehide',leave);
window.addEventListener('pageshow',e=>{if(e.persisted)(mode==='objeto'?openObject:openCamera)()});
document.addEventListener('visibilitychange',()=>{
  if(mode!=='camara')return;
  if(document.hidden){leave();return}
  if(!['cameraDenied','noCamera','deniedMotion','error'].includes(phase))openCamera();
});
if(new URLSearchParams(location.search).get('modo')==='objeto'||!mobile)openObject();
else openCamera();
