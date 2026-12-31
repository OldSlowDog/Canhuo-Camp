import { blocked } from '../core/World.js';
import { mat } from '../rendering/Effects.js';
import { key, registerPick, unregisterPick } from './Grid.js';

/* ---- neighbor-aware log walls ----
   A wall cell renders an arm toward each orthogonal wall neighbor
   (built or blueprint): logs run from the center junction post to
   past the shared cell edge, so straight runs, L corners, T and +
   junctions meet with no notch at any angle. Where a run ends, a
   stub with an end post finishes the segment instead of leaving a
   half-cell gap. A diagonal neighbor with no shared orthogonal
   wall gets a diagonal log arm to a corner post on the shared
   corner (owned by the northern cell, so exactly one is drawn).
   Occupancy/collision are unchanged: one blocked cell per wall.
   Parts are merged per material tone (<=3 meshes per segment) and
   share geometry/materials across all walls. */
export var WALL_DIRS=[{bit:1,dx:0,dz:-1},{bit:2,dx:1,dz:0},
               {bit:4,dx:0,dz:1},{bit:8,dx:-1,dz:0}];
export var WALL_DIAGS=[{bit:1,dx:1,dz:-1},{bit:2,dx:1,dz:1},
                {bit:4,dx:-1,dz:1},{bit:8,dx:-1,dz:-1}];
export var wallGeoLog=new THREE.CylinderGeometry(0.13,0.13,1.5,7);
export var wallGeoPost=new THREE.CylinderGeometry(0.155,0.175,1.6,8);
export var wallGeoEnd=new THREE.CylinderGeometry(0.14,0.16,1.56,8);
export var wallGeoCap=new THREE.ConeGeometry(0.21,0.2,8);
export var wallGeoRail=new THREE.BoxGeometry(1,0.12,0.09);
export var wallMatA=mat(0x7a5a38),wallMatB=mat(0x8a683f),wallMatC=mat(0x5f452a);
export function isWallAt(gx,gz){
  var b=blocked[key(gx,gz)];return !!(b&&b.type==='wall');
}
export function wallMaskAt(gx,gz){
  var mask=0,diag=0,i,d;
  for(i=0;i<4;i++){d=WALL_DIRS[i];
    if(isWallAt(gx+d.dx,gz+d.dz))mask|=d.bit;}
  for(i=0;i<4;i++){d=WALL_DIAGS[i];
    if(isWallAt(gx+d.dx,gz+d.dz)&&!isWallAt(gx+d.dx,gz)&&
       !isWallAt(gx,gz+d.dz))diag|=d.bit;}
  return{mask:mask,diag:diag};
}
export function wallHash(a,b,c){
  var x=Math.sin(a*127.1+b*311.7+c*74.7)*43758.5453;
  return x-Math.floor(x);
}
export function mergeWallParts(parts){
  var pos=[],nor=[],uv=[],idx=[],off=0;
  var m4=new THREE.Matrix4(),nm=new THREE.Matrix3(),v=new THREE.Vector3();
  parts.forEach(function(p){
    var g=p.geo,pa=g.attributes.position,na=g.attributes.normal,
        ua=g.attributes.uv,i,j;
    m4.compose(new THREE.Vector3(p.x,p.y,p.z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(0,p.ry||0,0)),
      new THREE.Vector3(p.sx==null?1:p.sx,p.sy==null?1:p.sy,
        p.sz==null?1:p.sz));
    nm.getNormalMatrix(m4);
    for(i=0;i<pa.count;i++){
      v.fromBufferAttribute(pa,i).applyMatrix4(m4);
      pos.push(v.x,v.y,v.z);
      v.fromBufferAttribute(na,i).applyMatrix3(nm).normalize();
      nor.push(v.x,v.y,v.z);
      uv.push(ua?ua.getX(i):0,ua?ua.getY(i):0);
    }
    if(g.index)for(j=0;j<g.index.count;j++)idx.push(g.index.getX(j)+off);
    else for(j=0;j<pa.count;j++)idx.push(j+off);
    off+=pa.count;
  });
  var out=new THREE.BufferGeometry();
  out.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  out.setAttribute('normal',new THREE.Float32BufferAttribute(nor,3));
  out.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  out.setIndex(idx);
  return out;
}
export function clearWallChildren(group,keep){
  var keeps=keep?(Array.isArray(keep)?keep:[keep]):null;
  for(var i=group.children.length-1;i>=0;i--){
    var c=group.children[i];
    if(keeps&&keeps.indexOf(c)>=0)continue;
    group.remove(c);
    if(c.userData.mergedGeo)c.geometry.dispose();
  }
}
/* extended=true is the placement ghost: arms reach one log into the
   neighbor cell so the preview visibly touches the existing wall
   (incl. the side of a straight run, which only grows its T arm
   once the blueprint is actually placed). */
export function buildWallChildren(group,ghost,info,gx,gz,extended){
  info=info||{mask:0,diag:0};gx=gx||0;gz=gz||0;
  var gmat=null;
  if(ghost){
    gmat=group.userData.wallMat||
      new THREE.MeshStandardMaterial({color:0x2e9fd8,emissive:0x0d4a6b,roughness:0.85});
    group.userData.wallMat=gmat;
  }
  var parts=[[],[],[]];
  function add(geo,tone,x,y,z,sx,sy,sz,ry){
    parts[ghost?0:tone].push({geo:geo,x:x,y:y,z:z,sx:sx,sy:sy,sz:sz,ry:ry});
  }
  function log(x,z,seed){
    var h=0.96+wallHash(gx,gz,seed)*0.07;
    add(wallGeoLog,wallHash(gz,gx,seed+40)>0.5?1:0,x,0.75*h,z,1,h,1);
  }
  function rail(d,from,to){
    /* rails on the camera side: +z for EW arms, +x for NS arms;
       they end exactly at the shared edge, abutting the neighbor's */
    var len=to-from,mid=(from+to)/2;
    [1.18,0.42].forEach(function(y){
      if(d.dz===0)add(wallGeoRail,1,d.dx*mid,y,0.13,len,1,1,0);
      else add(wallGeoRail,1,0.13,y,d.dz*mid,len,1,1,Math.PI/2);
    });
  }
  function arm(d){
    log(d.dx*0.24,d.dz*0.24,d.bit*10+1);
    log(d.dx*0.46,d.dz*0.46,d.bit*10+2);
    if(extended)log(d.dx*0.7,d.dz*0.7,d.bit*10+3);
    rail(d,0.18,0.5);
  }
  function stub(d){
    log(d.dx*0.26,d.dz*0.26,d.bit*10+5);
    add(wallGeoEnd,0,d.dx*0.45,0.78,d.dz*0.45);
    rail(d,0.18,0.45);
  }
  add(wallGeoPost,0,0,0.8,0);
  add(wallGeoCap,2,0,1.7,0);
  var dirs=WALL_DIRS.filter(function(d){return info.mask&d.bit;});
  if(info.mask===0){stub(WALL_DIRS[1]);stub(WALL_DIRS[3]);}
  else if(dirs.length===1){
    arm(dirs[0]);
    stub(WALL_DIRS.filter(function(d){
      return d.dx===-dirs[0].dx&&d.dz===-dirs[0].dz;})[0]);
  }else dirs.forEach(arm);
  WALL_DIAGS.forEach(function(d){
    if(!(info.diag&d.bit))return;
    log(d.dx*0.2,d.dz*0.2,100+d.bit*10+1);
    log(d.dx*0.36,d.dz*0.36,100+d.bit*10+2);
    if(d.dz>0)add(wallGeoEnd,0,d.dx*0.5,0.78,d.dz*0.5);
  });
  var mats=ghost?[gmat]:[wallMatA,wallMatB,wallMatC];
  parts.forEach(function(list,tone){
    if(!list.length)return;
    var m=new THREE.Mesh(mergeWallParts(list),mats[tone]);
    m.castShadow=!ghost;m.receiveShadow=true;
    m.userData.mergedGeo=true;
    group.add(m);
  });
}
export function makeWall(ghost,info,gx,gz,extended){
  var g=new THREE.Group();
  buildWallChildren(g,ghost,info,gx,gz,extended);
  return g;
}
/* rebuild one wall segment if its connections (or built state)
   changed; group transform/scale and blueprint opacity survive */
export function refreshWall(obj,force){
  if(!obj||obj.type!=='wall')return;
  var info=wallMaskAt(obj.gx,obj.gz);
  var sig=info.mask+'/'+info.diag+'/'+(obj.built?1:0);
  if(!force&&obj.wallSig===sig)return;
  obj.wallSig=sig;
  unregisterPick(obj.group);
  clearWallChildren(obj.group);
  buildWallChildren(obj.group,!obj.built,info,obj.gx,obj.gz,false);
  if(!obj.built){
    var m=obj.group.userData.wallMat;
    m.transparent=true;
    if(!obj.mats||obj.mats.indexOf(m)<0)m.opacity=0.4;
    obj.mats=[m];
  }else obj.mats=null;
  registerPick(obj.group,{kind:'object',obj:obj});
}
export function refreshWallsAround(gx,gz){
  for(var dx=-1;dx<=1;dx++)for(var dz=-1;dz<=1;dz++){
    var b=blocked[key(gx+dx,gz+dz)];
    if(b&&b.type==='wall')refreshWall(b);
  }
}
