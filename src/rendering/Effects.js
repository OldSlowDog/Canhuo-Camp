import { view } from '../core/Viewport.js';
import { WIND, rnd } from '../core/World.js';
import { camera } from './CameraController.js';
import { renderer, scene } from './SceneManager.js';
import { tileToWorld } from '../world/Grid.js';

/* ---- soft light & atmosphere helpers ---- */
export function radialTexture(stops,size){
  size=size||128;
  var cv=document.createElement('canvas');cv.width=cv.height=size;
  var ctx=cv.getContext('2d');
  var gr=ctx.createRadialGradient(size/2,size/2,0,size/2,size/2,size/2);
  stops.forEach(function(s){gr.addColorStop(s[0],s[1]);});
  ctx.fillStyle=gr;ctx.fillRect(0,0,size,size);
  return new THREE.CanvasTexture(cv);
}
/* true radial falloff to zero alpha: glow pools have no disc edge */
export var glowTex=radialTexture([[0,'rgba(255,255,255,0.9)'],[0.28,'rgba(255,255,255,0.46)'],
  [0.58,'rgba(255,255,255,0.16)'],[0.85,'rgba(255,255,255,0.035)'],[1,'rgba(255,255,255,0)']]);
export var blobTex=radialTexture([[0,'rgba(10,12,8,0.85)'],[0.52,'rgba(10,12,8,0.44)'],
  [0.84,'rgba(10,12,8,0.12)'],[1,'rgba(10,12,8,0)']]);
export var blobMat=new THREE.MeshBasicMaterial({map:blobTex,transparent:true,opacity:0.34,depthWrite:false});
export var blobGeo=new THREE.PlaneGeometry(2,2);
export function makeBlob(radius,zScale){
  var m=new THREE.Mesh(blobGeo,blobMat);
  m.rotation.x=-Math.PI/2;m.position.y=0.018;m.renderOrder=2;
  m.scale.set(radius,radius*(zScale||1),1);
  m.userData.noPick=true;
  return m;
}
export var cloudTex=(function(){
  var cv=document.createElement('canvas');cv.width=256;cv.height=128;
  var ctx=cv.getContext('2d');
  [[70,78,52],[118,64,62],[168,76,54],[96,86,44],[148,88,46],[128,52,40]].forEach(function(b){
    var gr=ctx.createRadialGradient(b[0],b[1],0,b[0],b[1],b[2]);
    gr.addColorStop(0,'rgba(255,255,255,0.55)');
    gr.addColorStop(0.6,'rgba(255,255,255,0.22)');
    gr.addColorStop(1,'rgba(255,255,255,0)');
    ctx.fillStyle=gr;ctx.fillRect(0,0,256,128);
  });
  return new THREE.CanvasTexture(cv);
})();
export var smokeTex=(function(){
  var cv=document.createElement('canvas');cv.width=cv.height=128;
  var ctx=cv.getContext('2d');
  [[64,64,58],[44,54,34],[84,50,36],[52,84,32],[82,82,30]].forEach(function(b){
    var gr=ctx.createRadialGradient(b[0],b[1],0,b[0],b[1],b[2]);
    gr.addColorStop(0,'rgba(255,255,255,0.5)');
    gr.addColorStop(0.65,'rgba(255,255,255,0.18)');
    gr.addColorStop(1,'rgba(255,255,255,0)');
    ctx.fillStyle=gr;ctx.fillRect(0,0,128,128);
  });
  return new THREE.CanvasTexture(cv);
})();
export var leafTex=(function(){
  var cv=document.createElement('canvas');cv.width=cv.height=64;
  var ctx=cv.getContext('2d');
  ctx.translate(32,32);ctx.rotate(0.6);
  var gr=ctx.createRadialGradient(0,0,2,0,0,26);
  gr.addColorStop(0,'rgba(255,255,255,1)');
  gr.addColorStop(0.75,'rgba(255,255,255,0.85)');
  gr.addColorStop(1,'rgba(255,255,255,0)');
  ctx.fillStyle=gr;
  ctx.beginPath();
  ctx.moveTo(0,-27);ctx.quadraticCurveTo(15,-6,0,27);
  ctx.quadraticCurveTo(-15,-6,0,-27);ctx.fill();
  return new THREE.CanvasTexture(cv);
})();
export var rippleTex=radialTexture([[0,'rgba(255,255,255,0)'],[0.62,'rgba(255,255,255,0)'],
  [0.78,'rgba(255,255,255,0.75)'],[0.92,'rgba(255,255,255,0.14)'],[1,'rgba(255,255,255,0)']]);
/* gradient sky dome (horizon -> zenith), graded by applyDaylight */
export var skyUniforms={topColor:{value:new THREE.Color(0x4a5480)},
  horizonColor:{value:new THREE.Color(0xd98d54)}};
export var skyDome=new THREE.Mesh(new THREE.SphereGeometry(165,24,14),
  new THREE.ShaderMaterial({uniforms:skyUniforms,side:THREE.BackSide,
    depthWrite:false,fog:false,
    vertexShader:'varying vec3 vP;void main(){vP=position;'+
      'gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
    fragmentShader:'uniform vec3 topColor;uniform vec3 horizonColor;varying vec3 vP;'+
      'void main(){float h=normalize(vP).y;float t=pow(max(h,0.0),0.5);'+
      'vec3 c=mix(horizonColor,topColor,t);'+
      'c=mix(c,horizonColor*0.7,smoothstep(0.0,-0.28,h));'+
      'gl_FragColor=vec4(c,1.0);\n'+
      '#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}'}));
skyDome.renderOrder=-10;skyDome.frustumCulled=false;scene.add(skyDome);
export var starMat=new THREE.PointsMaterial({color:0xcdd8f2,size:1.7,sizeAttenuation:false,
  transparent:true,opacity:0,depthWrite:false,fog:false});
export var starsMesh=null;
(function(){
  var pos=new Float32Array(380*3);
  for(var i=0;i<380;i++){
    var a=Math.random()*Math.PI*2,e=0.14+Math.random()*1.25,r=152;
    pos[i*3]=Math.cos(a)*Math.cos(e)*r;
    pos[i*3+1]=Math.sin(e)*r;
    pos[i*3+2]=Math.sin(a)*Math.cos(e)*r;
  }
  var g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.BufferAttribute(pos,3));
  var stars=new THREE.Points(g,starMat);
  stars.frustumCulled=false;stars.renderOrder=-9;scene.add(stars);
  starsMesh=stars;
})();
export function skySprite(color,scale,opacity){
  var m=new THREE.Sprite(new THREE.SpriteMaterial({map:glowTex,color:color,
    transparent:true,opacity:opacity,depthWrite:false,fog:false,
    blending:THREE.AdditiveBlending}));
  m.scale.set(scale,scale,1);m.renderOrder=-8;scene.add(m);return m;
}
export var sunSprite=skySprite(0xffb066,56,0.5);
export var moonHalo=skySprite(0x8fa8cc,44,0);
export var moonSprite=skySprite(0xdfe8f4,13,0);
export var cloudMat=new THREE.SpriteMaterial({map:cloudTex,transparent:true,opacity:0.4,
  depthWrite:false,fog:false});
export var skyClouds=[];
for(var sci=0;sci<8;sci++){
  var sc=new THREE.Sprite(cloudMat);
  var sang=-2.7+sci*0.62+(Math.random()-0.5)*0.3,sr=108+Math.random()*26;
  sc.position.set(Math.cos(sang)*sr,20+Math.random()*17,Math.sin(sang)*sr);
  var sw=36+Math.random()*26;sc.scale.set(sw,sw*0.34,1);sc.renderOrder=-7;
  scene.add(sc);skyClouds.push(sc);
}
/* one wind drives sway, smoke, leaves, dust and cloud shadows */
export function sstep(a,b,x){
  var t=Math.max(0,Math.min(1,(x-a)/(b-a)));return t*t*(3-2*t);
}
export function flicker(t,seed){
  return 0.9+0.1*(0.55*Math.sin(t*11.3+seed)+
    0.3*Math.sin(t*23.7+seed*2.1)+0.15*Math.sin(t*5.1+seed*3.7));
}

export function mat(c,r){return new THREE.MeshStandardMaterial({color:c,roughness:r==null?0.9:r,metalness:0});}
export function box(w,h,d,c,x,y,z){
  var m=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),mat(c));
  m.position.set(x||0,y||0,z||0);m.castShadow=true;m.receiveShadow=true;return m;
}
export function cyl(rt,rb,h,c,x,y,z,seg){
  var m=new THREE.Mesh(new THREE.CylinderGeometry(rt,rb,h,seg||10),mat(c));
  m.position.set(x||0,y||0,z||0);m.castShadow=true;m.receiveShadow=true;return m;
}
export function cone(r,h,c,x,y,z,seg){
  var m=new THREE.Mesh(new THREE.ConeGeometry(r,h,seg||9),mat(c));
  m.position.set(x||0,y||0,z||0);m.castShadow=true;return m;
}
export function sph(r,c,x,y,z,sy){
  var m=new THREE.Mesh(new THREE.SphereGeometry(r,12,10),mat(c));
  m.position.set(x||0,y||0,z||0);if(sy)m.scale.y=sy;m.castShadow=true;return m;
}
export var pointSystems=[];
export function makePointSystem(cap,tex,blending,renderOrder){
  var geo=new THREE.BufferGeometry();
  var pos=new Float32Array(cap*3),col=new Float32Array(cap*3);
  var size=new Float32Array(cap),alpha=new Float32Array(cap),angle=new Float32Array(cap);
  function attr(arr,n){
    var a=new THREE.BufferAttribute(arr,n);a.setUsage(THREE.DynamicDrawUsage);return a;
  }
  geo.setAttribute('position',attr(pos,3));
  geo.setAttribute('aColor',attr(col,3));
  geo.setAttribute('aSize',attr(size,1));
  geo.setAttribute('aAlpha',attr(alpha,1));
  geo.setAttribute('aAngle',attr(angle,1));
  geo.setDrawRange(0,0);
  var uniforms={uTex:{value:tex},uScale:{value:900},uAlpha:{value:1}};
  var material=new THREE.ShaderMaterial({uniforms:uniforms,transparent:true,
    depthWrite:false,blending:blending,
    vertexShader:[
      'attribute float aSize;attribute float aAlpha;',
      'attribute vec3 aColor;attribute float aAngle;',
      'varying float vA;varying vec3 vC;varying float vAng;uniform float uScale;',
      'void main(){vA=aAlpha;vC=aColor;vAng=aAngle;',
      'vec4 mv=modelViewMatrix*vec4(position,1.0);',
      'gl_PointSize=aSize*uScale/max(1.0,-mv.z);',
      'gl_Position=projectionMatrix*mv;}'].join('\n'),
    fragmentShader:[
      'uniform sampler2D uTex;uniform float uAlpha;',
      'varying float vA;varying vec3 vC;varying float vAng;',
      'void main(){vec2 uv=gl_PointCoord-0.5;',
      'float cs=cos(vAng),sn=sin(vAng);',
      'uv=mat2(cs,-sn,sn,cs)*uv+0.5;',
      'vec4 tex=texture2D(uTex,uv);',
      'gl_FragColor=vec4(vC,tex.a*vA*uAlpha);',
      'if(gl_FragColor.a<0.004)discard;',
      '#include <tonemapping_fragment>',
      '#include <colorspace_fragment>',
      '}'].join('\n')});
  var points=new THREE.Points(geo,material);
  points.frustumCulled=false;points.renderOrder=renderOrder;
  scene.add(points);
  var sys={cap:cap,parts:[],uniforms:uniforms,
    spawn:function(p){
      if(sys.parts.length>=cap)return null;
      var c0=new THREE.Color(p.color),c1=new THREE.Color(p.color1||p.color);
      var q={x:p.x,y:p.y,z:p.z,vx:p.vx||0,vy:p.vy||0,vz:p.vz||0,
        life:p.life||1,t:p.t||0,size0:p.size0||0.15,size1:p.size1||p.size0||0.15,
        alpha:p.alpha==null?0.9:p.alpha,grav:p.grav||0,drag:p.drag||0,
        windK:p.windK||0,swayAmp:p.swayAmp||0,swayFreq:p.swayFreq||2,
        phase:p.phase||Math.random()*6.28,angle:p.angle||0,spin:p.spin||0,
        blink:p.blink||0,floorY:p.floorY,
        r0:c0.r,g0:c0.g,b0:c0.b,r1:c1.r,g1:c1.g,b1:c1.b};
      sys.parts.push(q);return q;
    },
    update:function(dt){
      var i,p,lt;
      for(i=sys.parts.length-1;i>=0;i--){
        p=sys.parts[i];p.t+=dt;
        if(p.t>=p.life){sys.parts.splice(i,1);continue;}
        p.vy-=p.grav*dt;
        if(p.drag){
          var dk=Math.max(0,1-p.drag*dt);
          p.vx*=dk;p.vz*=dk;p.vy*=Math.max(0,1-p.drag*0.55*dt);
        }
        p.x+=(p.vx+WIND.x*p.windK*WIND.gust+
          Math.sin(WIND.t*p.swayFreq+p.phase)*p.swayAmp)*dt;
        p.z+=(p.vz+WIND.z*p.windK*WIND.gust+
          Math.cos(WIND.t*p.swayFreq*0.83+p.phase)*p.swayAmp)*dt;
        p.y+=p.vy*dt;
        if(p.floorY!=null&&p.y<p.floorY){p.y=p.floorY;p.vy=0;}
        p.angle+=p.spin*dt;
      }
      for(i=0;i<sys.parts.length;i++){
        p=sys.parts[i];lt=p.t/p.life;
        pos[i*3]=p.x;pos[i*3+1]=p.y;pos[i*3+2]=p.z;
        col[i*3]=p.r0+(p.r1-p.r0)*lt;
        col[i*3+1]=p.g0+(p.g1-p.g0)*lt;
        col[i*3+2]=p.b0+(p.b1-p.b0)*lt;
        size[i]=p.size0+(p.size1-p.size0)*lt;
        var a=p.alpha*sstep(0,0.14,lt)*(1-sstep(0.52,1,lt));
        if(p.blink)a*=Math.pow(Math.max(0,Math.sin(p.t*p.blink+p.phase)),2);
        alpha[i]=a;angle[i]=p.angle;
      }
      geo.setDrawRange(0,sys.parts.length);
      geo.attributes.position.needsUpdate=true;
      geo.attributes.aColor.needsUpdate=true;
      geo.attributes.aSize.needsUpdate=true;
      geo.attributes.aAlpha.needsUpdate=true;
      geo.attributes.aAngle.needsUpdate=true;
    }};
  pointSystems.push(sys);
  return sys;
}
export var fxSys=makePointSystem(520,glowTex,THREE.NormalBlending,8);
export var smokeSys=makePointSystem(170,smokeTex,THREE.NormalBlending,9);
export var emberSys=makePointSystem(140,glowTex,THREE.AdditiveBlending,9);
export var pollenSys=makePointSystem(90,glowTex,THREE.AdditiveBlending,8);
export var fireflySys=makePointSystem(60,glowTex,THREE.AdditiveBlending,9);
export var leafSys=makePointSystem(70,leafTex,THREE.NormalBlending,8);
export function setPointScale(){
  var s=renderer.domElement.height*0.5/Math.tan(camera.fov*Math.PI/360);
  pointSystems.forEach(function(sys){sys.uniforms.uScale.value=s;});
}
setPointScale();
export function burst(obj,color,n,up){
  var w=(obj&&obj.gx!=null)?tileToWorld(obj.gx,obj.gz):{x:obj.x,z:obj.z};
  for(var i=0;i<(n||10);i++){
    fxSys.spawn({x:w.x+(rnd()-0.5)*0.5,y:0.5+rnd()*0.7,z:w.z+(rnd()-0.5)*0.5,
      vx:(rnd()-0.5)*1.7,vy:(up||1.6)*(0.5+rnd()),vz:(rnd()-0.5)*1.7,
      life:0.7+rnd()*0.5,size0:0.13,size1:0.05,alpha:0.95,
      grav:3.2,floorY:0.05,color:color});
  }
}
/* soft work dust / leaf puffs: slow, expanding, fading */
export function puff(x,y,z,color,n,opts){
  opts=opts||{};
  for(var i=0;i<(n||6);i++){
    fxSys.spawn({x:x+(rnd()-0.5)*(opts.spread||0.5),
      y:y+(rnd()-0.5)*0.3,z:z+(rnd()-0.5)*(opts.spread||0.5),
      vx:(rnd()-0.5)*0.55,vy:0.35+rnd()*0.5,vz:(rnd()-0.5)*0.55,
      life:0.9+rnd()*0.8,size0:opts.size||0.22,size1:(opts.size||0.22)*2.6,
      alpha:opts.alpha==null?0.4:opts.alpha,grav:-0.12,drag:1.6,
      windK:0.35,spin:(rnd()-0.5)*2.4,color:color,
      color1:opts.color1||color});
  }
}
export function updateParticles(dt){
  pointSystems.forEach(function(sys){sys.update(dt);});
}
export var floats=[];
export function floatText(x,y,z,text,color){
  var el=document.createElement('div');
  el.className='float';el.textContent=text;el.style.color=color||'#f3ead9';
  (document.getElementById('app')||document.body).appendChild(el);
  floats.push({el:el,x:x,y:y,z:z,t:0});
}
export var projV=new THREE.Vector3();
export function updateFloats(dt){
  for(var i=floats.length-1;i>=0;i--){
    var f=floats[i];f.t+=dt;f.y+=dt*0.55;
    if(f.t>1.6){f.el.remove();floats.splice(i,1);continue;}
    projV.set(f.x,f.y,f.z).project(camera);
    f.el.style.left=((projV.x*0.5+0.5)*view.w)+'px';
    f.el.style.top=((-projV.y*0.5+0.5)*view.h)+'px';
    f.el.style.opacity=String(1-f.t/1.6);
  }
}
