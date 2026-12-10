const $=id=>document.getElementById(id);
const preview=$('preview'), canvas=$('mundo'), object=$('pieza'), action=$('action');
const mobile=/Android|iPhone|iPad|iPod/i.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
let revision=0, mode, stream, world, phase, watchdog, motionGranted=false;
const guidance={
  opening:['Abriendo la cámara','Permite el acceso a la cámara trasera.'],
  loading:['Apunta hacia el suelo','Busca una superficie plana, con textura y buena luz.'],
  motion:['Activa el seguimiento','Permite el movimiento del celular para ubicar la superficie.','Continuar'],
  scan:['Busca una superficie plana','Apunta hacia abajo y mueve el celular despacio de lado a lado.'],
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
  $('reticle').hidden=!['scan','steady'].includes(state);
  $('reticle').classList.toggle('stable',state==='steady');
  document.body.dataset.phase=state;
}
function releasePreview(){
  stream?.getTracks().forEach(t=>t.stop());stream=null;preview.srcObject=null;
}
function leave(){
  ++revision;clearTimeout(watchdog);releasePreview();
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
async function track(token){
  show('loading');
  try{
    const module=await import('./mundo.js');
    const [xr,stone]=await Promise.all([module.loadEngine(),module.loadStone()]);
    if(token!==revision)return;
    releasePreview();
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
    world=module.startWorld(xr,canvas,stone,onState);
  }catch(error){
    console.warn('Preparación RA:',String(error));
    if(token===revision){leave();show('error')}
  }
}
const motionAPIs=[window.DeviceMotionEvent,window.DeviceOrientationEvent].filter(api=>typeof api?.requestPermission==='function');
async function enableMotion(){
  const token=revision;
  // iOS requires both requests to originate in this button's click.
  try{
    const grants=await Promise.all(motionAPIs.map(api=>api.requestPermission()));
    if(token!==revision)return;
    if(!grants.every(p=>p==='granted')){leave();show('deniedMotion');return}
    motionGranted=true;await track(token);
  }catch{if(token===revision){leave();show('deniedMotion')}}
}
async function openCamera(){
  const token=switchMode('camara');show('opening');
  if(!mobile){show('noCamera');return}
  if(!navigator.mediaDevices?.getUserMedia){show('noCamera');return}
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
