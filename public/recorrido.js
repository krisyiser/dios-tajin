// A green sight identifies the printed code. Walking needs independent
// evidence of camera translation in the same metric coordinate system.
export function makeWalkLock(diameter){
  let locked=false, normal=false, weakSince=null, sample=null, misses=0, lastMismatch=-Infinity;
  let lastEye=null, lastTime=-Infinity;
  function reset(){
    locked=normal=false;
    weakSince=sample=lastEye=null;
    lastTime=lastMismatch=-Infinity;
    misses=0;
  }
  function frame(status,eye,now){
    const dt=now-lastTime;
    // An origin reset is not a physical step. Allow for low frame rates.
    const jump=lastEye && (dt>650 || eye.distanceTo(lastEye)>.12+2.5*dt/1000);
    lastTime=now;
    if(lastEye)lastEye.copy(eye);
    else lastEye=eye.clone();
    normal=status==='NORMAL' && !jump;
    if(normal)weakSince=null;
    else{
      sample=null;
      weakSince??=now;
      if(locked && (jump || now-weakSince>=320))return 'recover';
    }
    return locked ? (normal?'walking':'uncertain') : 'learning';
  }
  // Only called with an exact observation of the original code.
  function observe(point,eye,anchor,now){
    if(!normal)return;
    if(locked){
      // A reappearing print verifies the lock. Never drag the object
      // around in response to individual frames of a walking camera.
      if(point.distanceTo(anchor)>.16*diameter){
        misses=now-lastMismatch>450 ? 1 : misses+1;
        lastMismatch=now;
        if(misses>=3)return 'recover';
      }else misses=0;
      return;
    }
    if(!sample || now-sample.last>450 || now-sample.start>3500 ||
        point.distanceTo(sample.center)>.085*diameter){
      sample={start:now,last:now,count:1,center:point.clone(),eye:eye.clone()};
      return;
    }
    sample.last=now;
    sample.center.lerp(point,1/++sample.count);
    const baseline=Math.hypot(eye.x-sample.eye.x,eye.z-sample.eye.z);
    if(sample.count<4 || now-sample.start<400 || baseline<Math.max(.02,.12*diameter))return;
    if(anchor.distanceTo(sample.center)>.05*diameter)return;
    locked=true;
    sample=null;
    return 'locked';
  }
  return {frame,observe,reset,get locked(){return locked}};
}
