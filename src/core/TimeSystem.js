import { env, state } from './World.js';
import { blobMat, cloudMat, moonHalo, moonSprite, skyUniforms, sstep, starMat, sunSprite } from '../rendering/Effects.js';
import { hemi, renderer, scene, sun } from '../rendering/SceneManager.js';
import { terrain } from '../world/Terrain.js';

export var skyStops=[
 {h:0,   top:0x0d1428,hor:0x1e2946,sun:0x93a9d4,sunI:0.42,hemi:0.47,exp:1.0,hs:0x44557e,hg:0x2c2620,fog:[30,80]},
 {h:5,   top:0x141c33,hor:0x2c3652,sun:0x93a9d4,sunI:0.42,hemi:0.48,exp:1.01,hs:0x4c5c84,hg:0x302a22,fog:[30,82]},
 {h:6.5, top:0x3d4a6e,hor:0xc98a5e,sun:0xffb37a,sunI:1.1, hemi:0.55,exp:1.04,hs:0x7d84a4,hg:0x453729,fog:[32,86]},
 {h:8,   top:0x5f83a8,hor:0xc7b49a,sun:0xffd9a8,sunI:1.9, hemi:0.72,exp:1.08,hs:0x93a9c2,hg:0x52432f,fog:[35,90]},
 {h:11,  top:0x6f9cc4,hor:0xbccfc9,sun:0xfff0d6,sunI:2.35,hemi:0.86,exp:1.1, hs:0x9db8d6,hg:0x5a4c38,fog:[38,94]},
 {h:15,  top:0x6890b8,hor:0xb4c4bd,sun:0xffe3b8,sunI:2.25,hemi:0.84,exp:1.1, hs:0x98b2cc,hg:0x584a36,fog:[37,92]},
 {h:17.5,top:0x4a5480,hor:0xd98d54,sun:0xffa860,sunI:1.85,hemi:0.66,exp:1.12,hs:0x8a7a9a,hg:0x4a3a2c,fog:[34,88]},
 {h:19,  top:0x2c3358,hor:0xb06a48,sun:0xff8a4d,sunI:0.85,hemi:0.5, exp:1.05,hs:0x5f5f84,hg:0x3a2f26,fog:[31,84]},
 {h:20.5,top:0x161f38,hor:0x2c3550,sun:0x93a9d4,sunI:0.42,hemi:0.49,exp:1.01,hs:0x485a80,hg:0x2e2822,fog:[30,80]},
 {h:24,  top:0x0d1428,hor:0x1e2946,sun:0x93a9d4,sunI:0.42,hemi:0.47,exp:1.0,hs:0x44557e,hg:0x2c2620,fog:[30,80]}
];
export var _c1=new THREE.Color(),_c2=new THREE.Color(),_c3=new THREE.Color();
export var _v1=new THREE.Vector3(),_v2=new THREE.Vector3();
export var WATER_DAY=new THREE.Color(0x3d6a80),WATER_NIGHT=new THREE.Color(0x1c3044),
    WATER_DUSK=new THREE.Color(0x8a5f42);
export function applyDaylight(){
  var h=state.hour,i=0;
  while(i<skyStops.length-2&&skyStops[i+1].h<h)i++;
  var a=skyStops[i],b=skyStops[i+1];
  var t=sstep(a.h,b.h,h);
  skyUniforms.topColor.value.copy(_c1.setHex(a.top).lerp(_c2.setHex(b.top),t));
  skyUniforms.horizonColor.value.copy(_c1.setHex(a.hor).lerp(_c2.setHex(b.hor),t));
  scene.background.copy(skyUniforms.horizonColor.value);
  scene.fog.color.copy(skyUniforms.horizonColor.value);
  scene.fog.near=a.fog[0]+(b.fog[0]-a.fog[0])*t;
  scene.fog.far=a.fog[1]+(b.fog[1]-a.fog[1])*t;
  sun.color.copy(_c1.setHex(a.sun).lerp(_c2.setHex(b.sun),t));
  sun.intensity=a.sunI+(b.sunI-a.sunI)*t;
  hemi.intensity=a.hemi+(b.hemi-a.hemi)*t;
  hemi.color.copy(_c1.setHex(a.hs).lerp(_c2.setHex(b.hs),t));
  hemi.groundColor.copy(_c1.setHex(a.hg).lerp(_c2.setHex(b.hg),t));
  renderer.toneMappingExposure=a.exp+(b.exp-a.exp)*t;
  /* sun arcs east->west by day; the same light becomes moonlight at
     night on a smooth continuation, so shadow direction never jumps */
  var ang=(h-6)/12*Math.PI,elev=Math.sin(ang);
  sun.position.set(Math.cos(ang)*-22,13+9*elev,9);
  env.dayF=sstep(-0.06,0.38,elev);
  env.nightF=1-sstep(-0.28,0.04,elev);
  env.duskF=Math.max(0,1-Math.abs(elev)/0.34);
  env.duskF=env.duskF*env.duskF*(3-2*env.duskF);
  /* sky bodies */
  var sd=_v1.copy(sun.position).normalize();
  sunSprite.position.copy(sd).multiplyScalar(148);
  sunSprite.material.opacity=0.14+0.5*env.duskF+0.22*env.dayF;
  sunSprite.material.color.copy(sun.color);
  var md=_v2.set(-sd.x,0.62,-0.45).normalize();
  moonSprite.position.copy(md).multiplyScalar(148);
  moonHalo.position.copy(moonSprite.position);
  moonSprite.material.opacity=0.92*env.nightF;
  moonHalo.material.opacity=0.34*env.nightF;
  starMat.opacity=env.nightF*(0.72+0.2*Math.sin(performance.now()*0.0009));
  cloudMat.opacity=0.13+0.3*env.dayF+0.1*env.duskF;
  cloudMat.color.copy(_c3.setHex(0xffffff)
    .lerp(skyUniforms.horizonColor.value,0.45*(1-env.dayF)+0.3*env.duskF));
  blobMat.opacity=0.17+0.18*env.dayF;
  if(terrain.waterMat){
    terrain.waterMat.color.copy(WATER_NIGHT).lerp(WATER_DAY,env.dayF).lerp(WATER_DUSK,env.duskF*0.45);
    terrain.waterMat.emissive.copy(_c1.setHex(0x10222c)).lerp(_c2.setHex(0x3a2418),env.duskF);
  }
}
export function phaseName(h){
  if(h<5)return'深夜';if(h<7)return'黎明';if(h<11)return'上午';
  if(h<14)return'正午';if(h<17)return'下午';if(h<19.5)return'黄昏';
  if(h<22)return'夜晚';return'深夜';
}

/* campfire fuel: 24h per wood. Visual factor decays gradually to 0
   through its final day, capped full at >=1 day left. */
