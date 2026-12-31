import { colonists, rnd } from '../core/World.js';
import { box, cyl, makeBlob, sph } from '../rendering/Effects.js';
import { scene } from '../rendering/SceneManager.js';
import { registerPick, tileToWorld } from '../world/Grid.js';
import { colonistBlobs } from '../world/Terrain.js';

export function nameSprite(name){
  var cv=document.createElement('canvas');cv.width=160;cv.height=44;
  var ctx=cv.getContext('2d');
  ctx.font='700 27px "PingFang SC","Microsoft YaHei",sans-serif';
  ctx.textAlign='center';ctx.shadowColor='rgba(0,0,0,.85)';ctx.shadowBlur=6;
  ctx.fillStyle='#f3ead9';ctx.fillText(name,80,30);
  var tex=new THREE.CanvasTexture(cv);tex.colorSpace=THREE.SRGBColorSpace;
  var sp=new THREE.Sprite(new THREE.SpriteMaterial({map:tex,transparent:true,depthWrite:false}));
  sp.scale.set(1.15,0.32,1);sp.position.y=1.78;return sp;
}
export function makeColonistMesh(coat,skin,hair,pants){
  var g=new THREE.Group();
  var legL=new THREE.Group(),legR=new THREE.Group();
  legL.position.set(-0.11,0.52,0);legR.position.set(0.11,0.52,0);
  legL.add(box(0.15,0.52,0.17,pants,0,-0.26,0));
  legR.add(box(0.15,0.52,0.17,pants,0,-0.26,0));
  legL.add(box(0.16,0.09,0.26,0x3a2e22,0,-0.5,0.04));
  legR.add(box(0.16,0.09,0.26,0x3a2e22,0,-0.5,0.04));
  g.add(legL);g.add(legR);
  g.add(cyl(0.21,0.27,0.58,coat,0,0.82,0,10));
  g.add(box(0.4,0.1,0.4,0x4a3826,0,0.56,0));
  g.add(box(0.34,0.42,0.16,0x6b543a,0,0.88,-0.27));
  var armL=new THREE.Group(),armR=new THREE.Group();
  armL.position.set(-0.3,1.05,0);armR.position.set(0.3,1.05,0);
  armL.add(cyl(0.075,0.065,0.5,coat,0,-0.24,0,8));
  armR.add(cyl(0.075,0.065,0.5,coat,0,-0.24,0,8));
  armL.add(sph(0.075,skin,0,-0.52,0));
  armR.add(sph(0.075,skin,0,-0.52,0));
  armL.rotation.z=0.14;armR.rotation.z=-0.14;
  g.add(armL);g.add(armR);
  g.add(sph(0.21,skin,0,1.34,0));
  g.add(sph(0.225,hair,0,1.42,-0.03,0.82));
  g.add(box(0.3,0.07,0.3,hair,0,1.5,0.02));
  g.userData.parts={legL:legL,legR:legR,armL:armL,armR:armR};
  return g;
}
export function initColonists(){
[
 {name:'林澈',role:'建造者',trait:'勤劳 · 手艺不错',coat:0x9a5a34,skin:0xe0b08c,hair:0x2e2118,pants:0x4c4238,gx:15,gz:17,skill:1.25},
 {name:'阿岚',role:'采集者',trait:'脚步轻快 · 乐观',coat:0x5d7350,skin:0xd9a37e,hair:0x171310,pants:0x3f3a30,gx:17,gz:15,skill:1.1},
 {name:'老周',role:'老猎手',trait:'沉稳 · 睡眠浅',coat:0x5a6470,skin:0xc98f66,hair:0x8a8578,pants:0x453c30,gx:14,gz:16,skill:0.95}
].forEach(function(d){
  var mesh=makeColonistMesh(d.coat,d.skin,d.hair,d.pants);
  var w=tileToWorld(d.gx,d.gz);
  mesh.position.set(w.x,0,w.z);
  mesh.add(nameSprite(d.name));
  scene.add(mesh);
  var c={name:d.name,role:d.role,trait:d.trait,skill:d.skill,coat:d.coat,mesh:mesh,
    x:w.x,z:w.z,gx:d.gx,gz:d.gz,path:[],state:'idle',job:null,onArrive:null,
    workT:0,workDur:1,idleT:rnd()*2,walkPhase:rnd()*6,face:rnd()*6.28,
    needs:{food:62+rnd()*16,rest:68+rnd()*14,mood:66+rnd()*16},
    status:'在营地待命',sleepObj:null,eatT:0,destTile:null,allowObj:null,
    wandering:false,checkT:0,nameSprite:mesh.children[mesh.children.length-1]};
  colonists.push(c);
  var cblob=makeBlob(0.44);cblob.position.set(w.x,0.02,w.z);scene.add(cblob);
  colonistBlobs.push({c:c,blob:cblob});
  registerPick(mesh,{kind:'colonist',c:c});
});
}
