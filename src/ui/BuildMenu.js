import { audio, sfx } from '../audio/AudioManager.js';
import { BUILDABLE, COSTS, NAMES, YIELD } from '../content/definitions.js';
import { CAMP, H, W, blocked, state, world } from '../core/World.js';
import { cam } from '../rendering/CameraController.js';
import { MODEL_FACTORIES, makeRing } from '../rendering/EntityRenderer.js';
import { scene } from '../rendering/SceneManager.js';
import { placeBlueprint } from '../systems/ConstructionSystem.js';
import { queueHarvest } from '../systems/JobSystem.js';
import { canAfford, costText } from '../systems/ResourceSystem.js';
import { $, toast } from './HUD.js';
import { clearSelection } from './SelectionPanel.js';
import { buildWallChildren, clearWallChildren, makeWall, wallMaskAt } from '../world/Building.js';
import { key, tileToWorld, worldToTile } from '../world/Grid.js';

export const build={ghost:null,anchor:null,dir:null,arrow:null};
/* continuous-build direction: inferred from the last two blueprints
   placed this session (8-direction, one cell incl. diagonals). The
   ghost then auto-advances that way; a far placement resets it. */

export function resetBuildDir(){
  build.anchor=null;build.dir=null;
  if(build.arrow)build.arrow.visible=false;
}
export function advanceGhostAfterPlace(t){
  if(build.anchor){
    var dx=t.gx-build.anchor.gx,dz=t.gz-build.anchor.gz;
    var cheb=Math.max(Math.abs(dx),Math.abs(dz));
    /* adjacent-ish (<=2 cells) sets/turns the direction, normalized
       to one cell; a far placement is a new anchor, no direction */
    build.dir=(cheb>=1&&cheb<=2)
      ?{dx:Math.sign(dx),dz:Math.sign(dz)}:null;
  }
  build.anchor={gx:t.gx,gz:t.gz};
  /* no direction yet: ghost stays put and waits for the player to
     tap the next cell. With a direction it advances exactly one
     cell that way, even if that cell is invalid (never skips). */
  state.ghostTile=build.dir
    ?{gx:t.gx+build.dir.dx,gz:t.gz+build.dir.dz}
    :{gx:t.gx,gz:t.gz};
}
export function ensureGhostArrow(){
  if(build.arrow)return build.arrow;
  var g=new THREE.Group();
  var m=new THREE.MeshBasicMaterial({color:0xffb84d,transparent:true,
    opacity:0.95,depthTest:false,depthWrite:false});
  var shaft=new THREE.Mesh(new THREE.BoxGeometry(0.36,0.03,0.13),m);
  shaft.position.x=-0.08;shaft.renderOrder=8;g.add(shaft);
  var head=new THREE.Mesh(new THREE.ConeGeometry(0.17,0.34,4),m);
  head.rotation.z=-Math.PI/2;head.rotation.y=Math.PI/4;
  head.scale.y=1;head.position.x=0.24;head.renderOrder=8;g.add(head);
  g.position.y=0.07;g.visible=false;scene.add(g);
  build.arrow=g;build.arrow.userData.mat=m;
  return g;
}
export function setTool(tool){
  state.tool=tool;
  if(tool!=='select'){clearSelection();state.follow=null;}
  $('toolSelect').classList.toggle('on',tool==='select');
  $('toolMark').classList.toggle('on',tool==='mark');
  $('toolBuild').classList.toggle('on',tool==='build');
  if(tool!=='build'){state.buildType=null;state.ghostTile=null;resetBuildDir();removeGhost();}
  renderTray();
  if(tool==='mark')toast('点选树木、岩石或浆果丛进行标记');
  if(tool==='build')toast('选一种建筑，点地面定位置，再点放置蓝图');
}
export var traySig='';
export function renderTray(){
  var tray=$('tray');
  var sig=state.tool+'|'+state.buildType+'|'+
    BUILDABLE.map(function(t){return canAfford(COSTS[t])?1:0;}).join('');
  if(sig===traySig&&tray.className.indexOf('show')>=0){updateGhost();return;}
  traySig=sig;
  document.body.classList.toggle('tray-open',state.tool!=='select');
  if(state.tool==='mark'){
    tray.className='plate show';
    tray.innerHTML='<button class="build-btn" id="markNear" style="min-width:200px">'+
      '<b>标记营地周围资源</b><span>自动标记最近的 6 处</span></button>';
    $('markNear').addEventListener('click',function(){
      audio();
      var cands=world.objects.filter(function(o){return YIELD[o.type]&&!o.marked&&!o.clearing;})
        .sort(function(a,b){
          return Math.hypot(a.gx-CAMP.gx,a.gz-CAMP.gz)-Math.hypot(b.gx-CAMP.gx,b.gz-CAMP.gz);
        }).slice(0,6);
      var n=0;
      cands.forEach(function(o){if(queueHarvest(o))n++;});
      toast(n?('已标记 '+n+' 处资源，殖民者开工了'):'附近没有可标记的资源了');
      sfx(n?'mark':'deny');
    });
    return;
  }
  if(state.tool!=='build'){tray.className='plate';tray.innerHTML='';traySig='';return;}
  tray.className='plate show';
  var html='<div class="build-legend">'+
    '<span><i style="background:#ffd94d"></i>黄色 = 预览（未放置）</span>'+
    '<span><i style="background:#2e9fd8"></i>蓝色 = 已放置蓝图</span></div>';
  BUILDABLE.forEach(function(t){
    html+='<button class="build-btn'+(state.buildType===t?' on':'')+
      (canAfford(COSTS[t])?'':' cant')+'" data-build="'+t+'"><b>'+NAMES[t]+'</b><span>'+
      costText(COSTS[t])+(canAfford(COSTS[t])?'':' · 材料不足')+'</span></button>';
  });
  if(state.buildType)
    html+='<button class="build-btn" id="placeBtn"><b>放置蓝图</b><span>放在黄色预览位置</span></button>'+
      '<button class="build-btn" id="cancelPlace" style="min-width:64px"><b>取消</b><span>不放了</span></button>';
  tray.innerHTML=html;
  tray.querySelectorAll('[data-build]').forEach(function(b){
    b.addEventListener('click',function(){
      audio();
      var t=b.getAttribute('data-build');
      if(state.buildType===t){
        state.buildType=null;state.ghostTile=null;resetBuildDir();removeGhost();renderTray();
        sfx('cancel');return;
      }
      sfx('tap');
      resetBuildDir();
      state.buildType=t;
      state.ghostTile=findFreeTileNear(worldToTile(cam.target.x,cam.target.z));
      makeGhost();renderTray();
      toast('点地面选位置（拖动只移视角），再点「放置蓝图」');
    });
  });
  var cancelPlace=$('cancelPlace');
  if(cancelPlace)cancelPlace.addEventListener('click',function(){
    sfx('cancel');
    state.buildType=null;state.ghostTile=null;resetBuildDir();removeGhost();renderTray();
  });
  var place=$('placeBtn');
  if(place)place.addEventListener('click',function(){
    audio();
    var t=state.ghostTile||worldToTile(cam.target.x,cam.target.z);
    if(placeBlueprint(state.buildType,t.gx,t.gz)){
      var pw=tileToWorld(t.gx,t.gz);
      sfx('place',{x:pw.x,z:pw.z});
      advanceGhostAfterPlace(t);
      updateGhost();
    }else updateGhost();
  });
  updateGhost();
}
/* placement preview vs placed blueprint: preview is warm yellow
   with a dashed outline, ground fill and a 预览 label; a placed
   blueprint is solid blue/cyan and grows with construction. */
export function makePreviewLabel(){
  var sp=new THREE.Sprite(new THREE.SpriteMaterial({
    transparent:true,depthWrite:false,depthTest:false}));
  sp.scale.set(1.5,0.375,1);sp.renderOrder=9;sp.userData.labelKey='';
  return sp;
}
export function setPreviewLabel(sp,text,color){
  var key=text+'|'+color;
  if(sp.userData.labelKey===key)return;
  sp.userData.labelKey=key;
  var cv=document.createElement('canvas');cv.width=384;cv.height=96;
  var ctx=cv.getContext('2d');
  var r=28,x=6,y=6,w=372,h=84;
  ctx.beginPath();
  ctx.moveTo(x+r,y);ctx.arcTo(x+w,y,x+w,y+h,r);
  ctx.arcTo(x+w,y+h,x,y+h,r);ctx.arcTo(x,y+h,x,y,r);
  ctx.arcTo(x,y,x+w,y,r);ctx.closePath();
  ctx.fillStyle='rgba(22,17,10,.86)';ctx.fill();
  ctx.lineWidth=5;ctx.strokeStyle=color;ctx.stroke();
  ctx.font='800 '+(text.length>6?34:42)+
    'px "PingFang SC","Microsoft YaHei",sans-serif';
  ctx.textAlign='center';ctx.textBaseline='middle';
  ctx.fillStyle=color;ctx.fillText(text,192,50);
  var tex=new THREE.CanvasTexture(cv);
  tex.colorSpace=THREE.SRGBColorSpace;
  if(sp.material.map)sp.material.map.dispose();
  sp.material.map=tex;sp.material.needsUpdate=true;
}
export function makeGhost(){
  removeGhost();
  if(!state.buildType)return;
  if(!state.ghostTile)state.ghostTile=worldToTile(cam.target.x,cam.target.z);
  var t=state.ghostTile;
  if(state.buildType==='wall'){
    var info=wallMaskAt(t.gx,t.gz);
    build.ghost=makeWall(true,info,t.gx,t.gz,true);
    build.ghost.userData.wallSig=info.mask+'/'+info.diag;
    var wm=build.ghost.userData.wallMat;
    wm.transparent=true;wm.opacity=0.55;wm.depthWrite=false;
  }else{
    var maker=MODEL_FACTORIES[state.buildType];
    build.ghost=maker(true);
    build.ghost.traverse(function(o){
      if(o.isMesh){o.material=o.material.clone();o.material.transparent=true;
        o.material.opacity=0.55;o.castShadow=false;o.material.depthWrite=false;}
    });
  }
  var isBed=state.buildType==='bed';
  var ring=makeRing(0xffd94d,0.62);ring.name='gring';
  if(isBed){ring.position.z=0.5;ring.scale.set(1,1.7,1);}
  build.ghost.add(ring);
  var fill=new THREE.Mesh(
    new THREE.PlaneGeometry(0.96,isBed?1.96:0.96),
    new THREE.MeshBasicMaterial({color:0xffd94d,transparent:true,
      opacity:0.16,depthWrite:false,side:THREE.DoubleSide}));
  fill.rotation.x=-Math.PI/2;fill.position.set(0,0.035,isBed?0.5:0);
  fill.renderOrder=4;fill.name='gfill';build.ghost.add(fill);
  var z0=-0.5,z1=isBed?1.5:0.5;
  var pts=[[-0.5,z0],[0.5,z0],[0.5,z1],[-0.5,z1],[-0.5,z0]]
    .map(function(q){return new THREE.Vector3(q[0],0.06,q[1]);});
  var outline=new THREE.Line(
    new THREE.BufferGeometry().setFromPoints(pts),
    new THREE.LineDashedMaterial({color:0xffe873,transparent:true,
      opacity:0.95,dashSize:0.16,gapSize:0.1,depthWrite:false}));
  outline.computeLineDistances();outline.renderOrder=8;
  outline.name='goutline';build.ghost.add(outline);
  var label=makePreviewLabel();label.name='glabel';
  label.position.set(0,state.buildType==='wall'?2.3:(isBed?1.25:1.35),
    isBed?0.5:0);
  build.ghost.add(label);
  scene.add(build.ghost);
  updateGhost();
}
export function removeGhost(){
  if(build.ghost){clearWallChildren(build.ghost);scene.remove(build.ghost);build.ghost=null;}
  if(build.arrow)build.arrow.visible=false;
}
export function ghostReason(t){
  if(!t||t.gx<1||t.gz<1||t.gx>=W-1||t.gz>=H-1)return'太靠边缘';
  if(blocked[key(t.gx,t.gz)])return'位置被占';
  if(state.buildType==='bed'&&(blocked[key(t.gx,t.gz+1)]||t.gz+1>=H-1))
    return'床需要两格空地';
  return null;
}
export function ghostValid(t){return!ghostReason(t);}
export function findFreeTileNear(c){
  if(ghostValid(c))return c;
  for(var r=1;r<=6;r++)
    for(var dx=-r;dx<=r;dx++)
      for(var dz=-r;dz<=r;dz++){
        if(Math.max(Math.abs(dx),Math.abs(dz))!==r)continue;
        var t={gx:c.gx+dx,gz:c.gz+dz};
        if(ghostValid(t))return t;
      }
  return c;
}
export function updateGhost(){
  if(!build.ghost||!state.ghostTile){
    if(build.arrow)build.arrow.visible=false;return;
  }
  var t=state.ghostTile;
  var w=tileToWorld(t.gx,t.gz);
  build.ghost.position.set(w.x,0.02,w.z);
  var ok=ghostValid(t);
  /* planning ahead without materials is allowed (colonists wait),
     so that state is amber with a note, not a hard invalid */
  var afford=!state.buildType||canAfford(COSTS[state.buildType]);
  var justPlaced=!ok&&!build.dir&&build.anchor&&
    t.gx===build.anchor.gx&&t.gz===build.anchor.gz;
  /* preview palette: warm yellow = ok, amber-orange = materials
     short (still preview-styled), red = invalid, pale = just placed.
     Placed blueprints stay blue, so the two never read alike. */
  var tint=justPlaced?0xfff3b0:(!ok?0xe5482e:(afford?0xffd94d:0xff8c1a));
  var accent=justPlaced?'#fff3b0':(!ok?'#ff6a4d':
    (afford?'#ffd94d':'#ffa02e'));
  var ring=build.ghost.getObjectByName('gring'),
      outline=build.ghost.getObjectByName('goutline'),
      fill=build.ghost.getObjectByName('gfill'),
      label=build.ghost.getObjectByName('glabel');
  if(state.buildType==='wall'){
    /* preview exactly how this segment will connect: rebuild the
       ghost whenever the neighbor connections at its tile change */
    var info=wallMaskAt(t.gx,t.gz),sig=info.mask+'/'+info.diag;
    if(build.ghost.userData.wallSig!==sig){
      build.ghost.userData.wallSig=sig;
      clearWallChildren(build.ghost,[ring,outline,fill,label]);
      buildWallChildren(build.ghost,true,info,t.gx,t.gz,true);
      var wm=build.ghost.userData.wallMat;
      wm.transparent=true;wm.opacity=0.55;wm.depthWrite=false;
    }
    build.ghost.rotation.y=0;
  }
  build.ghost.traverse(function(o){
    if(o.isMesh&&o.name!=='gring'&&o.name!=='gfill'){
      o.material.color.set(tint);
      if(o.material.emissive)
        o.material.emissive.set(tint).multiplyScalar(0.32);
    }
  });
  if(ring)ring.material.color.set(tint);
  if(outline)outline.material.color.set(accent);
  if(fill){fill.material.color.set(tint);
    fill.material.opacity=justPlaced?0.08:0.16;}
  if(label)setPreviewLabel(label,
    justPlaced?'已放置 · 点相邻格':
    (!ok?('预览 · '+ghostReason(t)):
    (!afford?'预览 · 材料不足':'预览')),accent);
  /* direction arrow, scene-level so it stays world-aligned */
  var arrow=ensureGhostArrow();
  if(build.dir){
    arrow.visible=true;
    arrow.position.set(w.x+build.dir.dx*0.82,0.07,w.z+build.dir.dz*0.82);
    arrow.rotation.y=-Math.atan2(build.dir.dz,build.dir.dx);
    arrow.userData.mat.color.setHex(tint);
  }else arrow.visible=false;
  var place=$('placeBtn');
  if(place){
    place.classList.toggle('invalid',!ok&&!justPlaced);
    if(justPlaced)
      place.innerHTML='<b>已放置</b><span>点相邻格定延伸方向</span>';
    else if(!ok)
      place.innerHTML='<b>'+ghostReason(t)+'</b><span>换个位置再放</span>';
    else if(!afford)
      place.innerHTML='<b>放置蓝图</b><span>材料不足 · 可先规划等材料</span>';
    else
      place.innerHTML='<b>放置蓝图</b><span>'+
        (build.dir?'沿箭头方向连续放置'
          :(build.anchor?'点相邻格定延伸方向':'放在黄色预览位置'))+'</span>';
  }
}
$('toolSelect').addEventListener('click',function(){audio();sfx('tap');setTool('select');});
$('toolMark').addEventListener('click',function(){audio();sfx('tap');setTool('mark');});
$('toolBuild').addEventListener('click',function(){audio();sfx('tap');setTool('build');});
