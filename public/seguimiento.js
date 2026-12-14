// In XR world coordinates a stationary marker should remain still. Correct
// translation only after repeated observations. Never infer tilt from a new
// contour after the initial gravity-aligned calibration.
export function makePositionFilter(){
  let previous=null, goal=null;
  let lastRead=-Infinity, lastStep=-Infinity, acceptedAt=-Infinity;
  function reset(){
    previous=goal=null;
    lastRead=lastStep=-Infinity;
  }
  function observe(position,eye,measured,now){
    const distance=eye.distanceTo(measured);
    if(!Number.isFinite(distance)||distance<=0)return false;
    const gap=now-lastRead;
    const prior=previous;
    previous=measured.clone();
    lastRead=now;
    // A single jump, especially on re-entry, must be confirmed before use.
    if(!prior || gap>450 || prior.distanceTo(measured)>distance*.13){
      goal=null;
      return false;
    }
    const ray=measured.clone().sub(eye).normalize();
    const target=goal??position;
    const residual=measured.clone().sub(target);
    const depth=residual.dot(ray);
    const lateral=residual.addScaledVector(ray,-depth);
    // Distance is more sensitive to pixel rounding than the centre ray.
    // Reject small, alternating errors instead of chasing them at rest.
    const before=prior.clone().sub(target);
    const along=before.dot(ray);
    const side=before.addScaledVector(ray,-along);
    const moveSide=lateral.length()>distance*.009 && side.dot(lateral)>distance*.005*lateral.length();
    const moveDepth=Math.abs(depth)>distance*.032 && depth*along>distance*.018*Math.abs(depth);
    // Finish an accepted move even after it enters the noise band.
    if(moveSide||moveDepth){
      acceptedAt=now;
      goal=target.clone();
      if(moveSide)goal.add(lateral);
      if(moveDepth)goal.addScaledVector(ray,depth);
    }
    return true;
  }
  function step(position,now){
    const dt=Math.min(80,Math.max(0,now-lastStep));
    lastStep=now;
    if(!goal)return false;
    if(now-acceptedAt>=160){
      position.copy(goal);
      goal=null;
    }else position.lerp(goal,1-Math.exp(-dt/44));
    return true;
  }
  function translate(delta){
    previous?.add(delta);
    goal?.add(delta);
  }
  return {reset,observe,step,translate};
}
