import { audioMuted, audioState, audioStats, fireAudioLevel, fireAudioPos, lerp, mixZoom, voiceCaps, voiceGroups } from '../audio/AudioManager.js';
import { NAMES, RESNAME } from '../content/definitions.js';
import { SFX_DUR } from '../content/sfx.js';
import { toLogical, view } from '../core/Viewport.js';
import { H, W, blocked, colonists, fires, state, water, world } from '../core/World.js';
import { groundAt } from '../input/InputController.js';
import { cam } from '../rendering/CameraController.js';
import { pointSystems } from '../rendering/Effects.js';
import { renderer, scene } from '../rendering/SceneManager.js';
import { fireFactor, formatFuel } from '../systems/EnvironmentSystem.js';
import { $ } from '../ui/HUD.js';
import { wallMaskAt } from '../world/Building.js';
import { key, tileToWorld, worldToTile } from '../world/Grid.js';
import { passable } from '../world/Pathfinder.js';
import { terrain } from '../world/Terrain.js';

/* ================= debug overlay =================
   Developer visualisation only: no gameplay state is read-write here,
   every layer is pointer-transparent and hidden unless toggled on. */
export var DBG={sound:false,collider:false,grid:false,ai:false,light:false,perf:false};
export var DBG_KEYS=['sound','collider','grid','ai','light','perf'];
export var PRIO_CSS=['#ff7a6e','#ffb84d','#a8d47e','#8fc6dd','#c9a6e8'];
export var PRIO_HEX=[0xff5a4e,0xffb84d,0x8fbf6a,0x7fb3c8,0xb48ce0];
export var dbgGroup=new THREE.Group();scene.add(dbgGroup);
export var soundGroup=new THREE.Group(),colliderGroup=new THREE.Group(),
    gridGroup=new THREE.Group(),aiGroup=new THREE.Group(),
    lightGroup=new THREE.Group();
[soundGroup,colliderGroup,gridGroup,aiGroup,lightGroup].forEach(function(g){
  g.visible=false;dbgGroup.add(g);
});
export function dbgAnyOn(){return DBG_KEYS.some(function(k){return DBG[k];});}
export function dbgNoRay(m){m.raycast=function(){};return m;}
export function dbgF(v,n){return (v==null||isNaN(v))?'--':Number(v).toFixed(n==null?2:n);}
export function dbgMakeLabel(cw,ch,sx,sy){
  var cv=document.createElement('canvas');cv.width=cw;cv.height=ch;
  var ctx=cv.getContext('2d');
  var tex=new THREE.CanvasTexture(cv);tex.colorSpace=THREE.SRGBColorSpace;
  var sp=new THREE.Sprite(new THREE.SpriteMaterial({map:tex,transparent:true,
    depthTest:false,depthWrite:false}));
  sp.scale.set(sx,sy,1);sp.renderOrder=32;dbgNoRay(sp);
  var lastKey='';
  return{sprite:sp,set:function(lines,color){
    if(typeof lines==='string')lines=[lines];
    var k=lines.join('\n')+'|'+(color||'');
    if(k===lastKey)return;lastKey=k;
    ctx.clearRect(0,0,cw,ch);
    ctx.fillStyle='rgba(16,12,9,0.80)';
    ctx.fillRect(1,1,cw-2,ch-2);
    ctx.strokeStyle=color||'rgba(243,234,217,0.45)';ctx.lineWidth=2;
    ctx.strokeRect(1,1,cw-2,ch-2);
    var fs=Math.min(ch*0.52,Math.floor(ch/(lines.length+0.55)));
    ctx.font='700 '+fs+'px ui-monospace,Menlo,Consolas,monospace';
    ctx.textAlign='center';ctx.textBaseline='middle';
    lines.forEach(function(line,i){
      ctx.fillStyle=i===0?(color||'#f3ead9'):'#e8dcc4';
      ctx.fillText(line,cw/2,ch*(i+0.5)/lines.length,cw-14);
    });
    tex.needsUpdate=true;
  }};
}
/* ---- sound source markers + log ---- */
export var soundLog=[],soundMarkers=null,ambMarkers=null,centerMarker=null;
export function dbgEnsureSoundMarkers(){
  if(soundMarkers)return;
  var ringGeo=new THREE.RingGeometry(0.84,1,40);ringGeo.rotateX(-Math.PI/2);
  var dotGeo=new THREE.CircleGeometry(0.09,16);dotGeo.rotateX(-Math.PI/2);
  var beamGeo=new THREE.CylinderGeometry(0.035,0.035,1.25,6,1,true);
  soundMarkers=[];
  for(var i=0;i<24;i++){
    var g=new THREE.Group();
    var m=new THREE.MeshBasicMaterial({color:0xffffff,transparent:true,
      opacity:0,depthTest:false,depthWrite:false,side:THREE.DoubleSide});
    var ring=dbgNoRay(new THREE.Mesh(ringGeo,m));ring.position.y=0.1;ring.renderOrder=28;
    var dot=dbgNoRay(new THREE.Mesh(dotGeo,m));dot.position.y=0.11;dot.renderOrder=28;
    var beam=dbgNoRay(new THREE.Mesh(beamGeo,m));beam.position.y=0.68;beam.renderOrder=28;
    var label=dbgMakeLabel(400,56,2.55,0.36);label.sprite.position.y=1.42;
    g.add(ring);g.add(dot);g.add(beam);g.add(label.sprite);
    g.visible=false;soundGroup.add(g);
    soundMarkers.push({g:g,mat:m,ring:ring,dot:dot,label:label,
      active:false,t:0,ttl:1,baseR:0.6,phase:Math.random()*6.28,seq:0});
  }
  function ambMarker(){
    var g=new THREE.Group();
    var m=new THREE.MeshBasicMaterial({color:0xb48ce0,transparent:true,
      opacity:0.55,depthTest:false,depthWrite:false,side:THREE.DoubleSide});
    var ring=dbgNoRay(new THREE.Mesh(ringGeo,m));ring.position.y=0.1;ring.renderOrder=27;
    var label=dbgMakeLabel(340,56,2.2,0.36);label.sprite.position.y=1.25;
    g.add(ring);g.add(label.sprite);g.visible=false;soundGroup.add(g);
    return{g:g,ring:ring,label:label,mat:m};
  }
  ambMarkers={pond:ambMarker(),fire:ambMarker()};
  var cg=new THREE.Group();
  var cm=new THREE.MeshBasicMaterial({color:0xffd24d,transparent:true,
    opacity:0.75,depthTest:false,depthWrite:false,side:THREE.DoubleSide});
  var cring=dbgNoRay(new THREE.Mesh(ringGeo,cm));
  cring.position.y=0.12;cring.scale.set(1.15,1,1.15);cring.renderOrder=27;
  var clab=dbgMakeLabel(220,52,1.35,0.32);clab.sprite.position.y=0.62;
  clab.set('镜头中心','#ffd24d');
  cg.add(cring);cg.add(clab.sprite);soundGroup.add(cg);
  centerMarker={g:cg,ring:cring};
}
export var dbgSeq=0;
export function dbgSoundEvent(e){
  if(!DBG||!DBG.sound)return;
  e.seq=++dbgSeq;e.at=performance.now();
  soundLog.push(e);
  if(soundLog.length>40)soundLog.splice(0,soundLog.length-40);
  dbgEnsureSoundMarkers();
  var mk=null,i;
  for(i=0;i<soundMarkers.length;i++)
    if(!soundMarkers[i].active){mk=soundMarkers[i];break;}
  if(!mk){
    mk=soundMarkers[0];
    soundMarkers.forEach(function(m){if(m.seq<mk.seq)mk=m;});
  }
  var isUI=e.x==null;
  var x=isUI?cam.target.x:e.x,z=isUI?cam.target.z:e.z;
  mk.g.position.set(x,0,z);
  mk.mat.color.setHex((e.status==='play'||e.status==='ended')?
    PRIO_HEX[e.prio]:0x9a938a);
  mk.baseR=0.34+Math.min(1.25,Math.abs(e.gain||0))*0.82;
  mk.dot.position.x=(e.pan||0)*0.55;
  mk.label.sprite.position.y=isUI?1.78:1.42;
  var sym=e.status==='play'?'♪':(e.status==='ended'?'✓':
    (e.status==='queue'?'…':(e.status==='steal'?'↷':'✕')));
  mk.label.set(sym+' '+e.kind+' P'+e.prio+' g'+dbgF(e.gain)+
    ' pan'+((e.pan||0)>=0?'+':'')+dbgF(e.pan)+' cw'+dbgF(e.centerW)+
    (isUI?' UI':'')+(e.reason?' '+e.reason:''),
    (e.status==='play'||e.status==='ended')?PRIO_CSS[e.prio]:'#c9bda6');
  mk.t=0;mk.seq=e.seq;
  mk.ttl=e.status==='play'?((SFX_DUR[e.kind]||0.45)+0.95):1.25;
  mk.active=true;mk.g.visible=true;
}
export function dbgUpdateSoundMarkers(dt,now){
  if(!soundMarkers)return;
  soundMarkers.forEach(function(mk){
    if(!mk.active)return;
    mk.t+=dt;
    if(mk.t>=mk.ttl){mk.active=false;mk.g.visible=false;return;}
    var fade=1-Math.max(0,(mk.t-(mk.ttl-0.55))/0.55);
    var pulse=1+0.16*Math.sin(now*0.012+mk.phase);
    var r=mk.baseR*pulse*(0.75+0.45*Math.min(1,mk.t*2.4));
    mk.ring.scale.set(r,1,r);
    mk.mat.opacity=0.9*Math.min(1,mk.t*7)*fade;
    mk.label.sprite.material.opacity=Math.min(1,mk.t*7)*fade;
  });
  if(centerMarker){
    centerMarker.g.position.set(cam.target.x,0,cam.target.z);
    var cs=1.15*(1+0.07*Math.sin(now*0.006));
    centerMarker.ring.scale.set(cs,1,cs);
  }
  if(ambMarkers){
    var pg=audioStats.gains.pond||0;
    ambMarkers.pond.g.visible=pg>0.0004;
    if(ambMarkers.pond.g.visible){
      ambMarkers.pond.g.position.set(terrain.pondCenter.x,0,terrain.pondCenter.z);
      var pr=0.7+Math.min(1.6,pg*38);
      ambMarkers.pond.ring.scale.set(pr,1,pr);
      ambMarkers.pond.label.set('pond P4 g'+dbgF(pg,3),PRIO_CSS[4]);
    }
    var fg=audioStats.gains.fire||0;
    ambMarkers.fire.g.visible=!!fireAudioPos&&fireAudioLevel>0.02;
    if(ambMarkers.fire.g.visible){
      ambMarkers.fire.g.position.set(fireAudioPos.x,0,fireAudioPos.z);
      var fr=0.8+Math.min(1.9,fireAudioLevel*1.15);
      ambMarkers.fire.ring.scale.set(fr,1,fr);
      ambMarkers.fire.label.set('fire-bed P4 g'+dbgF(fg,3)+
        ' lvl'+dbgF(fireAudioLevel),PRIO_CSS[4]);
    }
  }
}
export function dbgAudioReadout(){
  var caps=voiceCaps();
  var dropped=0;for(var p=0;p<5;p++)dropped+=audioStats.dropped[p]||0;
  var html='<span class="hd">声音来源</span> zoom '+Math.round(mixZoom*100)+
    '% dist '+dbgF(cam.dist,1)+' 上限 总'+caps.total+'/干活'+caps.work+
    '/细节'+caps.detail+'\n声部 '+voiceGroups.length+'组/'+audioState.activeVoices+
    '源 丢弃'+dropped+' 抢占'+audioStats.stolen+' 限流'+audioStats.throttled+
    ' duck'+audioStats.ducks+(audioMuted?' <span class="p0">静音</span>':'')+
    '\n<span class="dim">活跃:</span>';
  var act=voiceGroups.filter(function(g){return g.remaining>0;})
    .sort(function(a,b){return a.prio-b.prio||b.centerW-a.centerW;});
  if(!act.length)html+=' (无)';
  act.slice(0,7).forEach(function(g){
    html+='\n<span class="p'+g.prio+'">'+g.kind+' P'+g.prio+'</span> g'+
      dbgF(g.gain)+' pan'+((g.pan||0)>=0?'+':'')+dbgF(g.pan)+
      ' send'+dbgF(g.send)+' cw'+dbgF(g.centerW)+
      (g.x==null?' UI':' @'+dbgF(g.x,1)+','+dbgF(g.z,1));
  });
  var ag=audioStats.gains;
  html+='\n<span class="p4">环境</span> wind '+dbgF(ag.wind,3)+' leaves '+
    dbgF(ag.leaves,3)+' fire '+dbgF(ag.fire,3)+' pond '+dbgF(ag.pond,3);
  var cp=audioStats.clip;
  html+='\n<span class="p1">完整片段</span> '+(cp.ready?
    (cp.playing?cp.kind+' 播放中(不可抢占)':'空闲')+
    ' '+dbgF(cp.duration,2)+'s 完成'+cp.completedFull+
    ' 忽略重触发'+cp.ignored+' 排队'+cp.queued:'渲染中…');
  html+='\n<span class="dim">最近:</span>';
  if(!soundLog.length)html+=' (开启后开始记录)';
  soundLog.slice(-8).reverse().forEach(function(e){
    var sym=(e.status==='play'||e.status==='ended')?'✓':
      (e.status==='queue'?'…':(e.status==='steal'?'↷':'✕'));
    html+='\n'+sym+' <span class="p'+e.prio+'">'+e.kind+' P'+e.prio+
      '</span> g'+dbgF(e.gain)+' pan'+((e.pan||0)>=0?'+':'')+dbgF(e.pan)+
      ' cw'+dbgF(e.centerW)+(e.reason?' <span class="dim">'+e.reason+'</span>':'');
  });
  $('dbgAudio').innerHTML=html;
}
export var dbgFocusSize={w:0,h:0};
export function dbgUpdateFocus(){
  var el=$('dbgFocus'),lab=$('dbgFocusLab');
  if(!DBG.sound){el.classList.remove('show');lab.classList.remove('show');return;}
  var k=lerp(0.85,2.4,mixZoom),r=Math.sqrt(Math.LN2/k);
  var w=Math.min(view.w*0.94,r*view.w);
  var h=Math.min(view.h*0.78,r*view.h);
  if(Math.abs(w-dbgFocusSize.w)>2||Math.abs(h-dbgFocusSize.h)>2){
    dbgFocusSize={w:w,h:h};
    el.style.width=w+'px';el.style.height=h+'px';
    lab.style.top='calc(50% - '+(h/2-8)+'px)';
  }
  var caps=voiceCaps();
  var txt='听觉中心 cw≥0.5 · zoom '+Math.round(mixZoom*100)+
    '% · 声部上限 '+caps.total;
  if(lab.textContent!==txt)lab.textContent=txt;
  el.classList.add('show');lab.classList.add('show');
}
/* ---- shared debug geometry ---- */
export var dbgGeo=null,dbgWireMats={};
export function dbgEnsureGeo(){
  if(dbgGeo)return;
  var tile=new THREE.PlaneGeometry(0.96,0.96);tile.rotateX(-Math.PI/2);
  var circle=new THREE.CircleGeometry(1,36);circle.rotateX(-Math.PI/2);
  var ring=new THREE.RingGeometry(0.93,1,56);ring.rotateX(-Math.PI/2);
  dbgGeo={tile:tile,circle:circle,ring:ring,
    box:new THREE.BoxGeometry(1,1,1),
    cyl:new THREE.CylinderGeometry(0.5,0.5,1,10,1,true),
    cone:new THREE.ConeGeometry(0.5,1,9,1,true),
    sphere:new THREE.SphereGeometry(0.5,10,7)};
}
export function dbgWireMat(color,opacity){
  var k=color+'/'+opacity;
  if(!dbgWireMats[k])dbgWireMats[k]=new THREE.MeshBasicMaterial({color:color,
    wireframe:true,transparent:true,opacity:opacity==null?0.42:opacity,
    depthTest:false,depthWrite:false});
  return dbgWireMats[k];
}
export function dbgTintMat(color,opacity){
  var k='t'+color+'/'+opacity;
  if(!dbgWireMats[k])dbgWireMats[k]=new THREE.MeshBasicMaterial({color:color,
    transparent:true,opacity:opacity,depthTest:false,depthWrite:false,
    side:THREE.DoubleSide});
  return dbgWireMats[k];
}
export function dbgAddWire(parent,geo,color,x,y,z,sx,sy,sz,ry){
  var m=dbgNoRay(new THREE.Mesh(geo,dbgWireMat(color)));
  m.position.set(x,y,z);m.scale.set(sx,sy,sz);
  if(ry)m.rotation.y=ry;
  m.renderOrder=24;parent.add(m);return m;
}
export function dbgBlockedSig(){
  var built=0,blue=0;
  world.objects.forEach(function(o){if(o.built)built++;else blue++;});
  return Object.keys(blocked).length+'/'+world.objects.length+'/'+built+'/'+blue;
}
/* ---- colliders ---- */
export var colliderStatic=null,colonistColliders=null,dbgColliderSig='';
export var COLONIST_COL=[0xffb84d,0x8fbf6a,0x7fb3c8];
export function dbgRebuildColliders(){
  dbgEnsureGeo();
  if(!colliderStatic){
    colliderStatic=new THREE.Group();colliderGroup.add(colliderStatic);
    colonistColliders=colonists.map(function(c,i){
      var g=new THREE.Group();
      var foot=dbgNoRay(new THREE.Mesh(dbgGeo.ring,
        dbgTintMat(COLONIST_COL[i],0.95)));
      foot.position.y=0.09;foot.scale.set(0.36,1,0.36);foot.renderOrder=25;
      var body=dbgAddWire(g,dbgGeo.cyl,COLONIST_COL[i],0,0.8,0,0.66,1.6,0.66);
      g.add(foot);colliderGroup.add(g);
      return{g:g,foot:foot,body:body,c:c};
    });
  }
  while(colliderStatic.children.length)
    colliderStatic.remove(colliderStatic.children[0]);
  Object.keys(blocked).forEach(function(kk){
    var parts=kk.split(','),gx=+parts[0],gz=+parts[1];
    var w=tileToWorld(gx,gz),b=blocked[kk];
    var color=water[kk]?0x3d8ab8:((b&&b.type&&!b.built)?0x2e9fd8:0xd96a4e);
    var m=dbgNoRay(new THREE.Mesh(dbgGeo.tile,dbgTintMat(color,0.34)));
    m.position.set(w.x,0.068,w.z);m.renderOrder=19;colliderStatic.add(m);
  });
  world.objects.forEach(function(o){
    var w=tileToWorld(o.gx,o.gz);
    var color=!o.built?0x2e9fd8:
      ((o.type==='tree'||o.type==='rock'||o.type==='berry')?0xe8e0cc:0xff8a5c);
    var bs=o.baseScale||1;
    if(o.type==='tree')
      dbgAddWire(colliderStatic,dbgGeo.cone,color,w.x,2.25*bs,w.z,
        2.05*bs,4.5*bs,2.05*bs);
    else if(o.type==='rock')
      dbgAddWire(colliderStatic,dbgGeo.box,color,w.x,0.38,w.z,0.95,0.76,0.95);
    else if(o.type==='berry')
      dbgAddWire(colliderStatic,dbgGeo.sphere,color,w.x,0.45,w.z,1.18,0.92,1.18);
    else if(o.type==='wall'){
      /* one wire box per rendered axis (corner/T/+ get both) */
      var wm=wallMaskAt(o.gx,o.gz).mask;
      if((wm&10)||wm===0)
        dbgAddWire(colliderStatic,dbgGeo.box,color,w.x,0.78,w.z,
          1.06,1.56,0.36);
      if(wm&5)
        dbgAddWire(colliderStatic,dbgGeo.box,color,w.x,0.78,w.z,
          1.06,1.56,0.36,Math.PI/2);
    }
    else if(o.type==='bed')
      dbgAddWire(colliderStatic,dbgGeo.box,color,w.x,0.34,w.z+0.5,
        0.96,0.68,1.96);
    else if(o.type==='campfire')
      dbgAddWire(colliderStatic,dbgGeo.cyl,color,w.x,0.28,w.z,1.12,0.56,1.12);
  });
  var pondRing=dbgNoRay(new THREE.Mesh(dbgGeo.ring,dbgTintMat(0x3d8ab8,0.9)));
  pondRing.position.set(terrain.pondCenter.x,0.075,terrain.pondCenter.z);
  pondRing.scale.set(2.15,1,2.15);pondRing.renderOrder=20;
  colliderStatic.add(pondRing);
  dbgColliderSig=dbgBlockedSig();
}
export function dbgUpdateColonistColliders(){
  if(!colonistColliders)return;
  colonistColliders.forEach(function(cc){
    cc.g.position.set(cc.c.x,0,cc.c.z);
    var sleep=cc.c.state==='sleep';
    cc.foot.scale.set(0.36,1,sleep?0.72:0.36);
    cc.body.rotation.x=sleep?Math.PI/2:0;
    cc.body.position.y=sleep?0.36:0.8;
    cc.body.scale.set(0.66,sleep?1.7:1.6,0.66);
  });
}
/* ---- grid & paths ---- */
export var gridBuilt=false,gridTintMeshes=[],dbgGridSig='',dbgHover=null;
export var hoverMark=null,pathVisuals=null;
export function dbgQuadGeo(tiles){
  var pos=[];
  tiles.forEach(function(t){
    var x0=t.gx-W/2,z0=t.gz-H/2,x1=x0+1,z1=z0+1,y=0.052;
    pos.push(x0,y,z0,x1,y,z0,x1,y,z1,x0,y,z0,x1,y,z1,x0,y,z1);
  });
  var g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  return g;
}
export function dbgRebuildGridTint(){
  gridTintMeshes.forEach(function(m){
    gridGroup.remove(m);m.geometry.dispose();
  });
  gridTintMeshes=[];
  var walk=[],block=[],wat=[];
  for(var gx=0;gx<W;gx++)for(var gz=0;gz<H;gz++){
    var kk=key(gx,gz);
    if(water[kk])wat.push({gx:gx,gz:gz});
    else if(blocked[kk])block.push({gx:gx,gz:gz});
    else walk.push({gx:gx,gz:gz});
  }
  [[walk,0x8fbf6a,0.075],[block,0xd96a4e,0.2],[wat,0x3d8ab8,0.3]]
  .forEach(function(cfg){
    if(!cfg[0].length)return;
    var m=dbgNoRay(new THREE.Mesh(dbgQuadGeo(cfg[0]),
      dbgTintMat(cfg[1],cfg[2])));
    m.renderOrder=17;gridGroup.add(m);gridTintMeshes.push(m);
  });
  dbgGridSig=dbgBlockedSig();
}
export function dbgEnsureGrid(){
  dbgEnsureGeo();
  if(gridBuilt){dbgRebuildGridTint();return;}
  gridBuilt=true;
  var pts=[],i;
  for(i=0;i<=W;i++)pts.push(i-W/2,0.06,-H/2,i-W/2,0.06,H/2);
  for(i=0;i<=H;i++)pts.push(-W/2,0.06,i-H/2,W/2,0.06,i-H/2);
  var lg=new THREE.BufferGeometry();
  lg.setAttribute('position',new THREE.Float32BufferAttribute(pts,3));
  var lines=new THREE.LineSegments(lg,new THREE.LineBasicMaterial({
    color:0xf3ead9,transparent:true,opacity:0.17,depthTest:false,
    depthWrite:false}));
  lines.renderOrder=18;dbgNoRay(lines);gridGroup.add(lines);
  for(i=0;i<W;i+=5){
    var w=tileToWorld(i,0);
    var lab=dbgMakeLabel(110,52,0.78,0.37);
    lab.sprite.position.set(w.x,0.3,H/2+0.55);
    lab.set('x'+i,'#c9bda6');gridGroup.add(lab.sprite);
    var w2=tileToWorld(0,i);
    var lab2=dbgMakeLabel(110,52,0.78,0.37);
    lab2.sprite.position.set(-W/2-0.55,0.3,w2.z);
    lab2.set('z'+i,'#c9bda6');gridGroup.add(lab2.sprite);
  }
  var sq=[-0.5,0,-0.5,0.5,0,-0.5,0.5,0,0.5,-0.5,0,0.5];
  var sg=new THREE.BufferGeometry();
  sg.setAttribute('position',new THREE.Float32BufferAttribute(sq,3));
  var outline=new THREE.LineLoop(sg,new THREE.LineBasicMaterial({
    color:0xffd24d,transparent:true,opacity:0.95,depthTest:false,
    depthWrite:false}));
  outline.renderOrder=26;dbgNoRay(outline);
  var hlab=dbgMakeLabel(320,60,2.0,0.38);hlab.sprite.position.y=0.95;
  var hg=new THREE.Group();hg.add(outline);hg.add(hlab.sprite);
  hg.visible=false;gridGroup.add(hg);
  hoverMark={g:hg,label:hlab};
  pathVisuals=colonists.map(function(c,i){
    var geo=new THREE.BufferGeometry();
    geo.setAttribute('position',
      new THREE.BufferAttribute(new Float32Array(96*3),3)
        .setUsage(THREE.DynamicDrawUsage));
    geo.setDrawRange(0,0);
    var line=new THREE.Line(geo,new THREE.LineBasicMaterial({
      color:COLONIST_COL[i],transparent:true,opacity:0.95,
      depthTest:false,depthWrite:false}));
    line.renderOrder=26;line.frustumCulled=false;dbgNoRay(line);
    gridGroup.add(line);
    var dots=[];
    for(var d=0;d<36;d++){
      var dot=dbgNoRay(new THREE.Mesh(dbgGeo.circle,
        dbgTintMat(COLONIST_COL[i],0.9)));
      dot.scale.set(0.14,1,0.14);dot.position.y=0.115;dot.renderOrder=25;
      dot.visible=false;gridGroup.add(dot);dots.push(dot);
    }
    var target=dbgNoRay(new THREE.Mesh(dbgGeo.ring,
      dbgTintMat(0xffd24d,0.95)));
    target.scale.set(0.44,1,0.44);target.position.y=0.12;
    target.renderOrder=26;target.visible=false;gridGroup.add(target);
    return{c:c,line:line,geo:geo,dots:dots,target:target};
  });
  dbgRebuildGridTint();
}
export function dbgCellDesc(gx,gz){
  var kk=key(gx,gz),b=blocked[kk];
  if(water[kk])return'阻挡·水面';
  if(!b)return'可走';
  if(b===true)return'阻挡·地形';
  var names={tree:'树',rock:'岩石',berry:'浆果丛',wall:'原木墙',bed:'床',
    campfire:'篝火'};
  return'阻挡·'+(names[b.type]||b.type)+(b.built?'':'蓝图');
}
export function dbgUpdateGrid(now){
  if(!pathVisuals)return;
  var hover=dbgHover||worldToTile(cam.target.x,cam.target.z);
  hover={gx:Math.max(0,Math.min(W-1,hover.gx)),
         gz:Math.max(0,Math.min(H-1,hover.gz))};
  var hw=tileToWorld(hover.gx,hover.gz);
  hoverMark.g.visible=true;
  hoverMark.g.position.set(hw.x,0.1,hw.z);
  hoverMark.label.set('('+hover.gx+','+hover.gz+') '+
    dbgCellDesc(hover.gx,hover.gz),'#ffd24d');
  pathVisuals.forEach(function(pv){
    var c=pv.c,pts=[{x:c.x,z:c.z}];
    (c.path||[]).forEach(function(t){
      var w=tileToWorld(t.gx,t.gz);pts.push(w);
    });
    var targetPos=null;
    if(c.state==='work'&&c.job)targetPos=tileToWorld(c.job.obj.gx,c.job.obj.gz);
    else if(c.destTile&&(c.state==='move'||c.path.length))
      targetPos=tileToWorld(c.destTile.gx,c.destTile.gz);
    else if(c.job)targetPos=tileToWorld(c.job.obj.gx,c.job.obj.gz);
    if(targetPos&&pts.length<96)pts.push(targetPos);
    var attr=pv.geo.attributes.position,n=Math.min(96,pts.length);
    for(var i=0;i<n;i++){
      attr.setXYZ(i,pts[i].x,0.13,pts[i].z);
    }
    pv.geo.setDrawRange(0,n>1?n:0);
    attr.needsUpdate=true;
    pv.dots.forEach(function(dot,d){
      var t=(c.path||[])[d];
      if(!t){dot.visible=false;return;}
      var w=tileToWorld(t.gx,t.gz);
      dot.visible=true;dot.position.x=w.x;dot.position.z=w.z;
      var s=0.13+0.03*Math.sin(now*0.008-d*0.7);
      dot.scale.set(s,1,s);
    });
    pv.target.visible=!!targetPos;
    if(targetPos){
      pv.target.position.x=targetPos.x;pv.target.position.z=targetPos.z;
      var ts=0.44*(1+0.12*Math.sin(now*0.009));
      pv.target.scale.set(ts,1,ts);
    }
  });
}
/* ---- AI labels ---- */
export var aiLabels=null;
export function dbgJobDesc(j){
  var what=j.kind==='harvest'?('采集'+RESNAME[j.obj.type])
    :(j.kind==='clear'?('清除'+RESNAME[j.obj.type])
    :(j.kind==='demolish'?('拆除'+NAMES[j.obj.type])
    :(j.kind==='fuel'?'添柴篝火'
    :('建造'+NAMES[j.obj.type]))));
  return what+'@('+j.obj.gx+','+j.obj.gz+') '+
    (j.claimedBy?j.claimedBy.name:'待认领');
}
export function dbgEnsureAI(){
  if(aiLabels)return;
  aiLabels=colonists.map(function(c,i){
    var lab=dbgMakeLabel(360,128,2.05,0.73);
    aiGroup.add(lab.sprite);
    return{c:c,label:lab,color:PRIO_CSS[i===0?1:(i===1?2:3)]};
  });
}
export function dbgUpdateAI(){
  if(!aiLabels)return;
  aiLabels.forEach(function(al){
    var c=al.c;
    al.label.sprite.position.set(c.x,c.state==='sleep'?1.65:2.5,c.z);
    var job=c.job?dbgJobDesc(c.job):(c.sleepObj?'睡床@('+c.sleepObj.gx+','+
      c.sleepObj.gz+')':'无任务');
    al.label.set([
      c.name+' · '+c.state+' ('+c.gx+','+c.gz+')',
      job,
      '食'+Math.round(c.needs.food)+' 休'+Math.round(c.needs.rest)+
        ' 心'+Math.round(c.needs.mood)+' 路径'+(c.path?c.path.length:0)
    ],al.color);
  });
  var harvest=world.jobs.filter(function(j){return j.kind==='harvest';});
  var build=world.jobs.filter(function(j){return j.kind==='build';});
  var demo=world.jobs.filter(function(j){return j.kind==='demolish';});
  var clr=world.jobs.filter(function(j){return j.kind==='clear';});
  var fuel=world.jobs.filter(function(j){return j.kind==='fuel';});
  var claimed=world.jobs.filter(function(j){return j.claimedBy;}).length;
  var html='<span class="hd">AI / 任务队列</span> 共'+world.jobs.length+
    ' (采集'+harvest.length+' 建造'+build.length+' 拆除'+demo.length+
    ' 清除'+clr.length+' 添柴'+fuel.length+' 已认领'+claimed+')';
  if(!world.jobs.length)html+='\n<span class="dim">(队列空)</span>';
  world.jobs.slice(0,6).forEach(function(j){html+='\n· '+dbgJobDesc(j);});
  colonists.forEach(function(c){
    html+='\n'+c.name+' '+c.state+' 食'+Math.round(c.needs.food)+
      ' 休'+Math.round(c.needs.rest)+' 心'+Math.round(c.needs.mood);
  });
  $('dbgAI').innerHTML=html;
}
/* ---- light radius rings ---- */
export var lightItems=[];
export function dbgSyncLightItems(){
  dbgEnsureGeo();
  var all=fires.filter(function(o){return o.built;});
  lightItems=lightItems.filter(function(it){
    if(all.indexOf(it.obj)>=0)return true;
    lightGroup.remove(it.g);return false;
  });
  all.forEach(function(o){
    if(lightItems.some(function(it){return it.obj===o;}))return;
    var g=new THREE.Group();
    var outer=dbgNoRay(new THREE.Mesh(dbgGeo.ring,
      new THREE.MeshBasicMaterial({color:0xffb84d,transparent:true,
        opacity:0.5,depthTest:false,depthWrite:false,side:THREE.DoubleSide})));
    outer.position.y=0.09;outer.renderOrder=22;
    var inner=dbgNoRay(new THREE.Mesh(dbgGeo.ring,
      new THREE.MeshBasicMaterial({color:0xff8a3d,transparent:true,
        opacity:0.85,depthTest:false,depthWrite:false,side:THREE.DoubleSide})));
    inner.position.y=0.095;inner.renderOrder=22;
    var label=dbgMakeLabel(360,88,2.35,0.57);
    label.sprite.position.y=2.15;
    g.add(outer);g.add(inner);g.add(label.sprite);
    var w=tileToWorld(o.gx,o.gz);g.position.set(w.x,0,w.z);
    lightGroup.add(g);
    lightItems.push({obj:o,g:g,outer:outer,inner:inner,label:label});
  });
}
export function dbgUpdateLight(now){
  dbgSyncLightItems();
  lightItems.forEach(function(it){
    var o=it.obj,f=fireFactor(o);
    var outerR=f>0?(6+8*f):0.62;
    var glowR=3.7*(0.45+0.55*f);
    var pulse=1+0.012*Math.sin(now*0.005+o.gx);
    it.outer.scale.set(outerR*pulse,1,outerR*pulse);
    it.inner.scale.set(glowR,1,glowR);
    it.outer.material.color.setHex(f>0?0xffb84d:0x8a8578);
    it.outer.material.opacity=f>0?0.5:0.65;
    it.inner.visible=f>0;
    it.label.set('篝火 光照r'+dbgF(outerR,1)+
      ' 光晕r'+dbgF(glowR,1)+' f'+dbgF(f)+'\n燃料 '+
      (o.fuelHours>0?formatFuel(o.fuelHours):'已熄灭'),
      f>0?'#ffb84d':'#c9bda6');
  });
}
/* ---- perf + grid/collider readout ---- */
export var dbgPerf={fps:0,frameMs:0,renderMs:0,worst:0};
export function dbgPerfReadout(){
  var info=renderer.info.render;
  var parts=0;
  pointSystems.forEach(function(s){parts+=s.parts.length;});
  var html='<span class="hd">性能</span> FPS '+Math.round(dbgPerf.fps)+
    ' 帧 '+dbgF(dbgPerf.frameMs,1)+'ms (渲染 '+dbgF(dbgPerf.renderMs,1)+
    'ms 最差 '+dbgF(dbgPerf.worst,1)+'ms)'+
    '\ndraw '+info.calls+' 三角 '+(info.triangles>=1000
      ?dbgF(info.triangles/1000,1)+'k':info.triangles)+
    ' 粒子 '+parts+' 声部 '+voiceGroups.length+'组/'+audioState.activeVoices+'源'+
    '\n镜头 dist '+dbgF(cam.dist,1)+' yaw '+
    Math.round(((cam.yaw*180/Math.PI)%360+360)%360)+'° zoom '+
    Math.round(mixZoom*100)+
    '% 中心 ('+dbgF(cam.target.x,1)+','+dbgF(cam.target.z,1)+')'+
    '\n物体 '+world.objects.length+' 任务 '+world.jobs.length+' 阻挡格 '+
    Object.keys(blocked).length+' 第'+state.day+'天 '+dbgF(state.hour,2)+'h'+
    ' 速度x'+state.speed;
  if(window.performance&&performance.memory)
    html+=' 堆 '+Math.round(performance.memory.usedJSHeapSize/1048576)+'MB';
  $('dbgPerf').innerHTML=html;
}
export function dbgGridReadout(){
  var lines=[];
  if(DBG.grid){
    var hover=dbgHover||worldToTile(cam.target.x,cam.target.z);
    var gx=Math.max(0,Math.min(W-1,hover.gx));
    var gz=Math.max(0,Math.min(H-1,hover.gz));
    var walk=0;
    for(var x=0;x<W;x++)for(var z=0;z<H;z++)
      if(passable(x,z))walk++;
    lines.push('<span class="hd">网格</span> 悬停 ('+gx+','+gz+') '+
      dbgCellDesc(gx,gz)+' 可走 '+walk+'/'+(W*H));
    lines.push(colonists.map(function(c){
      return c.name+' 路径'+(c.path?c.path.length:0)+
        (c.destTile?'→('+c.destTile.gx+','+c.destTile.gz+')':'');
    }).join('  '));
  }
  if(DBG.collider){
    var blue=world.objects.filter(function(o){return!o.built;}).length;
    lines.push('<span class="hd">碰撞体</span> 阻挡格 '+
      Object.keys(blocked).length+' 物体 '+world.objects.length+
      ' 蓝图 '+blue+' 水格 '+Object.keys(water).length);
  }
  var el=$('dbgGrid');
  el.innerHTML=lines.join('\n');
  el.classList.toggle('show',lines.length>0);
}
/* ---- toggle plumbing ---- */
export function dbgSavePrefs(){
  try{localStorage.setItem('canhuo-debug-v1',JSON.stringify(DBG));}catch(e){}
}
export function dbgLoadPrefs(){
  try{
    var raw=localStorage.getItem('canhuo-debug-v1');
    if(!raw)return;
    var saved=JSON.parse(raw);
    DBG_KEYS.forEach(function(k){if(typeof saved[k]==='boolean')DBG[k]=saved[k];});
  }catch(e){}
}
export function dbgApply(){
  soundGroup.visible=DBG.sound;
  colliderGroup.visible=DBG.collider;
  gridGroup.visible=DBG.grid;
  aiGroup.visible=DBG.ai;
  lightGroup.visible=DBG.light;
  $('dbgAudio').classList.toggle('show',DBG.sound);
  $('dbgAI').classList.toggle('show',DBG.ai);
  $('dbgPerf').classList.toggle('show',DBG.perf);
  if(DBG.sound)dbgEnsureSoundMarkers();
  if(DBG.collider)dbgRebuildColliders();
  if(DBG.grid)dbgEnsureGrid();
  if(DBG.ai)dbgEnsureAI();
  if(DBG.light)dbgSyncLightItems();
  dbgGridReadout();
  dbgUpdateFocus();
  var n=DBG_KEYS.filter(function(k){return DBG[k];}).length;
  $('dbgCount').textContent=n;
  $('debugBtn').classList.toggle('any',n>0);
  document.querySelectorAll('[data-dbg]').forEach(function(row){
    row.setAttribute('aria-pressed',DBG[row.getAttribute('data-dbg')]
      ?'true':'false');
  });
}
export function dbgSet(k,v){
  if(DBG_KEYS.indexOf(k)<0)return;
  DBG[k]=!!v;dbgSavePrefs();dbgApply();
}
export function dbgPanelOpen(open){
  $('debugPanel').classList.toggle('show',open);
  $('debugBtn').setAttribute('aria-expanded',open?'true':'false');
  $('debugBtn').setAttribute('aria-label',open?'关闭调试选项':'打开调试选项');
}
$('debugBtn').addEventListener('click',function(){
  dbgPanelOpen(!$('debugPanel').classList.contains('show'));
});
$('dbgClose').addEventListener('click',function(){dbgPanelOpen(false);});
document.querySelectorAll('[data-dbg]').forEach(function(row){
  row.addEventListener('click',function(){
    var k=row.getAttribute('data-dbg');
    dbgSet(k,!DBG[k]);
  });
});
$('dbgAllOff').addEventListener('click',function(){
  DBG_KEYS.forEach(function(k){DBG[k]=false;});
  dbgSavePrefs();dbgApply();
});
window.addEventListener('keydown',function(e){
  if(e.key==='`'){e.preventDefault();dbgPanelOpen(
    !$('debugPanel').classList.contains('show'));}
},true);
window.addEventListener('keydown',function(e){
  if(e.key==='Escape'&&$('debugPanel').classList.contains('show')){
    e.stopPropagation();dbgPanelOpen(false);
  }
},true);
/* hover/tap cell for the grid layer; passive, never intercepts input */
['pointermove','pointerdown'].forEach(function(type){
  renderer.domElement.addEventListener(type,function(e){
    if(!DBG.grid)return;
    var lp=toLogical(e.clientX,e.clientY);
    var g=groundAt(lp.x,lp.y);
    if(g)dbgHover=worldToTile(g.x,g.z);
  },{passive:true});
});
/* ---- per-frame debug tick (zero work when everything is off) ---- */
export var dbgTickT=0;
export function dbgFrame(rawDt,now,renderMs){
  if(!dbgAnyOn())return;
  if(rawDt>0){
    var fps=1/Math.max(rawDt,0.001);
    dbgPerf.fps=dbgPerf.fps?dbgPerf.fps+(fps-dbgPerf.fps)*0.06:fps;
    var ms=rawDt*1000;
    dbgPerf.frameMs=dbgPerf.frameMs
      ?dbgPerf.frameMs+(ms-dbgPerf.frameMs)*0.08:ms;
    dbgPerf.worst=Math.max(ms,dbgPerf.worst-rawDt*6);
  }
  if(renderMs!=null)
    dbgPerf.renderMs=dbgPerf.renderMs
      ?dbgPerf.renderMs+(renderMs-dbgPerf.renderMs)*0.1:renderMs;
  if(DBG.sound){dbgUpdateSoundMarkers(rawDt,now);dbgUpdateFocus();}
  if(DBG.collider)dbgUpdateColonistColliders();
  if(DBG.grid)dbgUpdateGrid(now);
  if(DBG.ai&&aiLabels)aiLabels.forEach(function(al){
    al.label.sprite.position.set(al.c.x,
      al.c.state==='sleep'?1.65:2.5,al.c.z);
  });
  if(DBG.light)dbgUpdateLight(now);
  dbgTickT-=rawDt;
  if(dbgTickT>0)return;
  dbgTickT=0.22;
  var sig=dbgBlockedSig();
  if(DBG.collider&&sig!==dbgColliderSig)dbgRebuildColliders();
  if(DBG.grid&&sig!==dbgGridSig)dbgRebuildGridTint();
  if(DBG.sound)dbgAudioReadout();
  if(DBG.ai)dbgUpdateAI();
  if(DBG.perf)dbgPerfReadout();
  if(DBG.grid||DBG.collider)dbgGridReadout();
}
dbgLoadPrefs();
dbgApply();
