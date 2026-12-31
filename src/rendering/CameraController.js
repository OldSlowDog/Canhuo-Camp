import { view } from '../core/Viewport.js';

export var camera=new THREE.PerspectiveCamera(42,view.w/Math.max(1,view.h),0.1,220);
/* landscape-first, world-first: start pulled back so the whole camp
   plus nearby resources are visible even in the short Muse container
   (~730x412 logical); campfire stays centered. Players pinch in. */
var _aspect=view.w/Math.max(1,view.h);
export const cam={target:new THREE.Vector3(0.5,0,1),
  dist:(_aspect>=1.6?31:_aspect>1.2?33:36),pitch:0.92,yaw:0,yawTarget:0};
/* yaw-only orbit around the view center (pitch fixed). yaw=0 is the
   original view: camera south of center looking north (-z). All
   picking/pan/sound projection goes through the camera, so every
   system stays correct at any yaw. */
var _needleDeg=null;
export function applyCam(){
  cam.target.x=Math.max(-13.5,Math.min(13.5,cam.target.x));
  cam.target.z=Math.max(-13.5,Math.min(14.5,cam.target.z));
  var off=Math.cos(cam.pitch)*cam.dist;
  camera.position.set(cam.target.x+Math.sin(cam.yaw)*off,
    Math.sin(cam.pitch)*cam.dist,
    cam.target.z+Math.cos(cam.yaw)*off);
  camera.lookAt(cam.target.x,0.4,cam.target.z);
  camera.updateMatrixWorld();
  var deg=cam.yaw*180/Math.PI;
  if(_needleDeg===null||Math.abs(deg-_needleDeg)>0.2){
    _needleDeg=deg;
    var nd=document.getElementById('needle');
    if(nd)nd.style.transform='rotate('+deg.toFixed(1)+'deg)';
  }
}
export function rotateCamBy(rad){cam.yawTarget+=rad;}
export function resetNorth(){
  cam.yawTarget=Math.round(cam.yaw/(Math.PI*2))*Math.PI*2;
}
/* screen-right and screen-up directions on the ground at current yaw */
export function camRight(){return{x:Math.cos(cam.yaw),z:-Math.sin(cam.yaw)};}
export function camUpGround(){return{x:-Math.sin(cam.yaw),z:-Math.cos(cam.yaw)};}
applyCam();
