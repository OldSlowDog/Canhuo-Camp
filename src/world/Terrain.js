import { H, W, blocked, rnd, water } from '../core/World.js';
import { blobTex, cone, sstep } from '../rendering/Effects.js';
import { scene } from '../rendering/SceneManager.js';
import { key, tileToWorld } from './Grid.js';

export const terrain={waterMat:null,pondCenter:{x:0,z:0}};
export var colonistBlobs=[];
function buildGround(){
  var geo=new THREE.PlaneGeometry(W+34,H+34,96,96);
  geo.rotateX(-Math.PI/2);
  var pos=geo.attributes.position,colors=[];
  var cA=new THREE.Color(0x5d6b3f),cB=new THREE.Color(0x71804b),
      cC=new THREE.Color(0x49573a),cD=new THREE.Color(0x7d7c54),
      cE=new THREE.Color(0x66744a),cFar=new THREE.Color(0x3d4a33),
      tmp=new THREE.Color(),tmp2=new THREE.Color();
  for(var i=0;i<pos.count;i++){
    var x=pos.getX(i),z=pos.getZ(i);
    /* layered smooth noise: soft patches, no hard-edged contours */
    var n=Math.sin(x*0.32+1.7)*Math.cos(z*0.27-0.6)
         +0.55*Math.sin(x*0.11-z*0.16+0.4)
         +0.3*Math.sin((x+z)*0.53);
    tmp.copy(cC).lerp(cA,sstep(-1.15,0.25,n)).lerp(cB,sstep(0.35,1.5,n));
    var m=Math.sin(x*0.07+2.2)*Math.cos(z*0.09+1.1);
    tmp.lerp(cE,sstep(0.25,0.95,m)*0.45);
    /* worn dirt around camp, radial falloff */
    var dc=Math.hypot((x-0.5)/5.6,(z-0.5)/5.0);
    tmp.lerp(cD,(1-sstep(0.35,1.25,dc))*0.6);
    var edge=Math.max(Math.abs(x),Math.abs(z));
    tmp.lerp(cFar,sstep(15,26,edge));
    colors.push(tmp.r,tmp.g,tmp.b);
  }
  geo.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  var g=new THREE.Mesh(geo,new THREE.MeshStandardMaterial({vertexColors:true,roughness:1}));
  g.receiveShadow=true;scene.add(g);
}

function pond(){
  [[6,22],[7,22],[8,22],[6,23],[7,23],[8,23],[7,24],[8,24],[9,23]].forEach(function(c){
    water[key(c[0],c[1])]=true;blocked[key(c[0],c[1])]=true;
  });
  var w=tileToWorld(7.6,23.1);
  terrain.pondCenter={x:w.x,z:w.z};
  terrain.waterMat=new THREE.MeshStandardMaterial({color:0x3d6a80,roughness:0.16,
    metalness:0.08,transparent:true,opacity:0.94,
    emissive:0x1a3038,emissiveIntensity:0.35});
  var m=new THREE.Mesh(new THREE.CircleGeometry(2.15,30),terrain.waterMat);
  m.rotation.x=-Math.PI/2;m.position.set(w.x,0.03,w.z);m.receiveShadow=true;scene.add(m);
  var rim=new THREE.Mesh(new THREE.RingGeometry(2.02,2.5,30),
    new THREE.MeshStandardMaterial({color:0x8a7a58,roughness:1,transparent:true,opacity:0.85}));
  rim.rotation.x=-Math.PI/2;rim.position.set(w.x,0.02,w.z);rim.receiveShadow=true;scene.add(rim);
  /* soft dark wet edge so water meets ground without a hard ring */
  var wet=new THREE.Mesh(new THREE.PlaneGeometry(5.6,5.6),
    new THREE.MeshBasicMaterial({map:blobTex,transparent:true,opacity:0.3,depthWrite:false}));
  wet.rotation.x=-Math.PI/2;wet.position.set(w.x,0.012,w.z);wet.renderOrder=1;scene.add(wet);
}

function backdrop(){
  var i,a,r;
  for(i=0;i<9;i++){
    a=i/9*Math.PI*2+0.35;r=46+rnd()*10;
    var mh=13+rnd()*9;
    var m=cone(9+rnd()*7,mh,0x46536b,Math.cos(a)*r,mh/2-2,Math.sin(a)*r,6);
    m.castShadow=false;scene.add(m);
    var cap=cone(2.6,3.8,0xdfe6ee,Math.cos(a)*r,mh-2-1.4,Math.sin(a)*r,6);
    cap.castShadow=false;scene.add(cap);
  }
}


/* init order matters for the deterministic RNG sequence */
export function initTerrain(){ buildGround(); pond(); backdrop(); }
