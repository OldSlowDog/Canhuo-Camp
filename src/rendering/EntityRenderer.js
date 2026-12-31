import { BLOB_R } from '../content/definitions.js';
import { rnd } from '../core/World.js';
import { box, cone, cyl, glowTex, makeBlob, mat, sph } from './Effects.js';
import { scene } from './SceneManager.js';
import { tileToWorld } from '../world/Grid.js';

export function makeTree(){
  var g=new THREE.Group(),s=0.9+rnd()*0.45;
  g.add(cyl(0.13,0.2,1.15,0x5a4230,0,0.57,0,7));
  var c=[0x44603c,0x4d6b42,0x3c5738][Math.floor(rnd()*3)];
  /* canopy pivots at trunk top so wind sway bends, not slides */
  var canopy=new THREE.Group();canopy.position.y=1.05;
  canopy.add(cone(1.02,2.5,c,0,1.1,0,9));
  canopy.add(cone(0.78,2.0,c,0,2.2,0,9));
  canopy.add(cone(0.5,1.4,c,0,3.2,0,8));
  g.add(canopy);
  g.userData.canopy=canopy;
  g.userData.phase=rnd()*6.28;
  g.scale.set(s,s,s);g.rotation.y=rnd()*6.28;
  return g;
}
export function makeRock(){
  var g=new THREE.Group(),cols=[0x8b9299,0x7d858d,0x99a0a4];
  for(var i=0;i<3;i++){
    var m=new THREE.Mesh(new THREE.DodecahedronGeometry(0.42-i*0.09,0),mat(cols[i],0.95));
    m.position.set((rnd()-0.5)*0.55,0.3-i*0.05,(rnd()-0.5)*0.55);
    m.rotation.set(rnd()*3,rnd()*3,rnd()*3);
    m.castShadow=true;m.receiveShadow=true;g.add(m);
  }
  return g;
}
export function makeBerry(){
  var g=new THREE.Group();
  g.add(sph(0.52,0x4c6b3a,0,0.42,0,0.78));
  g.add(sph(0.38,0x55763f,0.34,0.34,0.18,0.8));
  g.add(sph(0.34,0x456335,-0.32,0.32,-0.12,0.8));
  for(var i=0;i<11;i++){
    var a=rnd()*6.28,rr=0.34+rnd()*0.24;
    g.add(sph(0.055,0xc2504a,Math.cos(a)*rr,0.42+rnd()*0.34,Math.sin(a)*rr));
  }
  return g;
}
export function makeBed(ghost){
  var g=new THREE.Group(),wood=ghost?0x2e9fd8:0x7a5a38;
  g.add(box(0.92,0.16,1.9,wood,0,0.28,0));
  g.add(box(0.92,0.62,0.1,wood,0,0.55,-0.95));
  g.add(box(0.92,0.4,0.1,wood,0,0.44,0.95));
  [[-0.4,-0.85],[0.4,-0.85],[-0.4,0.85],[0.4,0.85]].forEach(function(p){
    g.add(box(0.1,0.3,0.1,wood,p[0],0.15,p[1]));
  });
  g.add(box(0.8,0.13,1.76,ghost?0x7cc7ec:0xb8a888,0,0.42,0));
  g.add(box(0.8,0.09,1.15,ghost?0x1f7fb8:0x9a4f42,0,0.5,0.3));
  g.add(box(0.56,0.12,0.36,ghost?0xbfe6f7:0xe6dcc4,0,0.52,-0.66));
  return g;
}
export function makeGlow(radius,opacity){
  /* radial-gradient plane: alpha fades smoothly to zero at the rim */
  var m=new THREE.Mesh(new THREE.PlaneGeometry(radius*2,radius*2),
    new THREE.MeshBasicMaterial({map:glowTex,color:0xff9a3d,transparent:true,
      opacity:opacity,blending:THREE.AdditiveBlending,depthWrite:false}));
  m.rotation.x=-Math.PI/2;m.position.y=0.04;m.renderOrder=4;
  m.userData.noPick=true;m.userData.baseOpacity=opacity;
  return m;
}
export function makeHalo(scale,opacity){
  var m=new THREE.Sprite(new THREE.SpriteMaterial({map:glowTex,color:0xffa64d,
    transparent:true,opacity:opacity,blending:THREE.AdditiveBlending,depthWrite:false}));
  m.scale.set(scale,scale,1);m.renderOrder=6;
  m.userData.noPick=true;m.userData.baseScale=scale;m.userData.baseOpacity=opacity;
  return m;
}
export function flameMat(color,emissive,intensity){
  return new THREE.MeshStandardMaterial({color:color,emissive:emissive,
    emissiveIntensity:intensity,roughness:1,transparent:true,opacity:0.92,
    blending:THREE.AdditiveBlending,depthWrite:false});
}
export function makeCampfire(ghost){
  var g=new THREE.Group(),i;
  for(i=0;i<8;i++){
    var a=i/8*6.283;
    var s=new THREE.Mesh(new THREE.DodecahedronGeometry(0.15,0),mat(ghost?0x2e9fd8:0x848b91,0.95));
    s.position.set(Math.cos(a)*0.42,0.1,Math.sin(a)*0.42);
    s.rotation.set(rnd()*3,rnd()*3,0);s.castShadow=true;g.add(s);
  }
  for(i=0;i<4;i++){
    var log=cyl(0.06,0.07,0.72,ghost?0x2e9fd8:0x5a4230,0,0.12,0,6);
    log.rotation.z=Math.PI/2.3;log.rotation.y=i*1.57;g.add(log);
  }
  if(!ghost){
    var flame=new THREE.Group();
    var f1=cone(0.24,0.72,0xe8762a,0,0.46,0,8);
    f1.material=flameMat(0xe8762a,0xd95f16,1.6);
    var f2=cone(0.14,0.52,0xffc24d,0.05,0.44,0.04,8);
    f2.material=flameMat(0xffc24d,0xffa726,2.0);
    f1.castShadow=f2.castShadow=false;
    f1.renderOrder=f2.renderOrder=7;
    flame.add(f1);flame.add(f2);g.add(flame);
    var light=new THREE.PointLight(0xff9a3d,14,13,1.55);
    light.position.set(0,0.9,0);g.add(light);
    var glow=makeGlow(3.7,0.5);g.add(glow);
    var halo=makeHalo(2.3,0.34);halo.position.y=0.62;g.add(halo);
    g.userData.flame=flame;g.userData.light=light;g.userData.glow=glow;
    g.userData.halo=halo;
    g.userData.flameMats=[{m:f1.material,base:1.6},{m:f2.material,base:2.0}];
  }
  return g;
}
export function addBlobFor(obj){
  if(obj.blob||!BLOB_R[obj.type])return;
  var w=tileToWorld(obj.gx,obj.gz);
  var blob=makeBlob(BLOB_R[obj.type],obj.type==='bed'?1.45:1);
  blob.position.set(w.x,0.018,w.z);
  scene.add(blob);obj.blob=blob;
}
export function makeRing(color,r){
  var m=new THREE.Mesh(new THREE.RingGeometry(r-0.07,r,36),
    new THREE.MeshBasicMaterial({color:color,transparent:true,opacity:0.95,side:THREE.DoubleSide,depthWrite:false}));
  m.rotation.x=-Math.PI/2;m.position.y=0.045;m.renderOrder=5;return m;
}
export var selRing=makeRing(0xffb84d,0.62);selRing.visible=false;scene.add(selRing);


/* Model factory registry: type -> factory(ghost). Wall is special
   (neighbor-aware, extra args) and stays in world/Building.js.
   New building/resource: add definition in content/definitions.js
   and register its factory here. */
export const MODEL_FACTORIES = {
  tree: makeTree, rock: makeRock, berry: makeBerry,
  bed: makeBed, campfire: makeCampfire,
};
