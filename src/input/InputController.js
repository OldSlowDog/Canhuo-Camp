import { audio, sfx } from '../audio/AudioManager.js';
import { MARKVERB, YIELD } from '../content/definitions.js';
import { applyViewport, toLogical, view } from '../core/Viewport.js';
import { H, W, colonists, pickMeshes, state, water, world } from '../core/World.js';
import { applyCam, cam, camRight, camUpGround, camera, resetNorth, rotateCamBy } from '../rendering/CameraController.js';
import { setPointScale } from '../rendering/Effects.js';
import { renderer } from '../rendering/SceneManager.js';
import { queueHarvest, unmark } from '../systems/JobSystem.js';
import { ghostReason, removeGhost, renderTray, resetBuildDir, setTool, updateGhost } from '../ui/BuildMenu.js';
import { $, toast } from '../ui/HUD.js';
import { clearSelection, select } from '../ui/SelectionPanel.js';
import { key, tileToWorld, worldToTile } from '../world/Grid.js';

export function setSpeed(s){
  state.speed=s;
  $('sp0').classList.toggle('on',s===0);
  $('sp1').classList.toggle('on',s===1);
  $('sp3').classList.toggle('on',s===3);
}
$('sp0').addEventListener('click',function(){audio();sfx('unmark');setSpeed(0);});
$('sp1').addEventListener('click',function(){audio();sfx('select');setSpeed(1);});
$('sp3').addEventListener('click',function(){audio();sfx('select');setSpeed(3);});
$('rotL').addEventListener('click',function(){
  audio();sfx('tap');rotateCamBy(Math.PI/4);});
$('rotR').addEventListener('click',function(){
  audio();sfx('tap');rotateCamBy(-Math.PI/4);});
$('compass').addEventListener('click',function(){
  audio();sfx('select');resetNorth();toast('视角已重置为正北');});

/* pointer: pan / pinch / tap (drag never triggers tap) */
export var pointers={},panStart=null,pinchDist=0,pinchMid=null,pinchAngle=0,
    downInfo=null,rotateDrag=null;
export var raycaster=new THREE.Raycaster();
export var groundPlane=new THREE.Plane(new THREE.Vector3(0,1,0),0);
export function pickAt(px,py){
  raycaster.setFromCamera(new THREE.Vector2((px/view.w)*2-1,-(py/view.h)*2+1),camera);
  var hits=raycaster.intersectObjects(pickMeshes,false);
  if(hits.length){
    var ref=hits[0].object.userData.ref;
    if(state.tool!=='mark'||(ref.kind==='object'&&YIELD[ref.obj.type]))return ref;
  }
  /* forgiving fallback: nearest center within thumb radius on screen */
  var best=null,bestD=state.tool==='mark'?54:48,v=new THREE.Vector3();
  function consider(ref,x,y,z){
    v.set(x,y,z).project(camera);
    if(v.z>1)return;
    var sx=(v.x*0.5+0.5)*view.w,sy=(-v.y*0.5+0.5)*view.h;
    var d=Math.hypot(sx-px,sy-py);
    if(d<bestD){bestD=d;best=ref;}
  }
  if(state.tool!=='mark')colonists.forEach(function(c){
    consider({kind:'colonist',c:c},c.x,0.9,c.z);
  });
  var HGT={tree:2.1,rock:0.45,berry:0.5,wall:0.8,bed:0.45,campfire:0.45};
  world.objects.forEach(function(o){
    if(state.tool==='mark'&&!YIELD[o.type])return;
    var w=tileToWorld(o.gx,o.gz);
    consider({kind:'object',obj:o},w.x,HGT[o.type]||0.5,w.z);
  });
  if(best)return best;
  /* empty ground / pond: selectable terrain (info only) */
  if(state.tool==='select'){
    var g=groundAt(px,py);
    if(g){
      var t=worldToTile(g.x,g.z);
      if(t.gx>=0&&t.gz>=0&&t.gx<W&&t.gz<H){
        var tw=tileToWorld(t.gx,t.gz);
        return{kind:'terrain',gx:t.gx,gz:t.gz,
          water:!!water[key(t.gx,t.gz)],x:tw.x,z:tw.z};
      }
    }
  }
  return null;
}
export function groundAt(px,py){
  raycaster.setFromCamera(new THREE.Vector2((px/view.w)*2-1,-(py/view.h)*2+1),camera);
  var v=new THREE.Vector3();
  return raycaster.ray.intersectPlane(groundPlane,v)?v:null;
}
export function zoomAt(px,py,factor){
  var g0=groundAt(px,py);
  cam.dist=Math.max(13,Math.min(54,cam.dist*factor));
  applyCam();
  var g1=groundAt(px,py);
  if(g0&&g1){
    cam.target.x+=g0.x-g1.x;cam.target.z+=g0.z-g1.z;
    applyCam();
  }
}
export function handleTap(px,py){
  audio();
  if(state.tool==='build'){
    clearSelection();
    if(!state.buildType){toast('先选一种建筑，再点地面定位置');sfx('deny');return;}
    var g=groundAt(px,py);
    if(g){
      state.ghostTile=worldToTile(g.x,g.z);updateGhost();
      var reason=ghostReason(state.ghostTile);
      if(reason){toast(reason+'，点别处地面换位置');sfx('deny',{x:g.x,z:g.z});}
      else sfx('tap',{x:g.x,z:g.z});
    }
    return;
  }
  var ref=pickAt(px,py);
  if(state.tool==='mark'){
    clearSelection();
    if(ref&&ref.kind==='object'&&YIELD[ref.obj.type]){
      var rw=tileToWorld(ref.obj.gx,ref.obj.gz);
      if(ref.obj.marked){unmark(ref.obj);sfx('unmark',{x:rw.x,z:rw.z});toast('已取消标记');}
      else if(queueHarvest(ref.obj)){toast('已标记'+MARKVERB[ref.obj.type]);sfx('mark',{x:rw.x,z:rw.z});}
    }else{toast('点一棵树、一块岩石或浆果丛来标记');sfx('deny');}
    return;
  }
  if(ref){select(ref);sfx('select');}else{clearSelection();sfx('tap');}
}
export var el=renderer.domElement;
el.addEventListener('contextmenu',function(e){e.preventDefault();});
/* Gesture arbitration (window level).
   Two-finger twist/pinch must work with fingers anywhere, including
   on HUD plates at the screen edges where most controls live: the
   old canvas-only listeners never saw a finger that landed on HUD,
   so edge twists degenerated into one-finger pan or nothing.
   Rules: every pointer is registered here. A single finger on an
   interactive element (button/input/panel) keeps native click (and
   manual panel scroll); a single finger on canvas or a
   non-interactive HUD plate pans/taps the world. The moment a
   second finger lands, pending tap/pan/click are cancelled and
   twist+pinch+two-finger pan take over, wherever the fingers are. */
var suppressClickUntil=0;
window.addEventListener('click',function(e){
  if(performance.now()<suppressClickUntil){
    e.preventDefault();e.stopPropagation();
  }
},true);
function interactiveTarget(t){
  return !!(t&&t.closest&&t.closest(
    'button,input,select,textarea,a,label,#info,#debugPanel,#start,'+
    '#nextGoal,#objective,#toolbar,#camCtl'));
}
function scrollTarget(t){
  if(!t||!t.closest)return null;
  var panel=t.closest('#info,#debugPanel');
  if(panel)return{el:panel,axis:'y'};
  var tray=t.closest('#tray');
  if(tray)return{el:tray,axis:'x'};
  return null;
}
function beginPinch(){
  var ids=Object.keys(pointers);
  var a=pointers[ids[0]],b=pointers[ids[1]];
  pinchDist=Math.hypot(a.x-b.x,a.y-b.y);
  pinchMid={x:(a.x+b.x)/2,y:(a.y+b.y)/2};
  pinchAngle=Math.atan2(b.y-a.y,b.x-a.x);
  downInfo=null;panStart=null;state.follow=null;
  suppressClickUntil=performance.now()+600;
}
window.addEventListener('pointerdown',function(e){
  var lp=toLogical(e.clientX,e.clientY);
  if(e.pointerType==='mouse'&&(e.button===1||e.button===2)){
    if(e.target!==el)return;
    rotateDrag={id:e.pointerId,x:lp.x};
    downInfo=null;panStart=null;state.follow=null;
    return;
  }
  if(e.pointerType==='mouse'&&e.button!==0)return;
  var ui=interactiveTarget(e.target);
  pointers[e.pointerId]={x:lp.x,y:lp.y,ui:ui,moved:0,
    scroll:ui?scrollTarget(e.target):null};
  var ids=Object.keys(pointers);
  if(ids.length===2){beginPinch();return;}
  if(ids.length>2)return;
  if(!ui&&state.started){
    downInfo={x:lp.x,y:lp.y,t:performance.now(),moved:false};
    panStart={x:lp.x,y:lp.y,tx:cam.target.x,tz:cam.target.z};
  }else{downInfo=null;panStart=null;}
});
window.addEventListener('pointermove',function(e){
  var lp=toLogical(e.clientX,e.clientY);
  if(rotateDrag&&e.pointerId===rotateDrag.id){
    var rdx=lp.x-rotateDrag.x;rotateDrag.x=lp.x;
    cam.yaw+=rdx*0.008;cam.yawTarget=cam.yaw;applyCam();
    return;
  }
  var rec=pointers[e.pointerId];
  if(!rec)return;
  var mdx=lp.x-rec.x,mdy=lp.y-rec.y;
  rec.moved+=Math.hypot(mdx,mdy);
  pointers[e.pointerId]={x:lp.x,y:lp.y,ui:rec.ui,moved:rec.moved,
    scroll:rec.scroll};
  var ids=Object.keys(pointers);
  if(ids.length>=2){
    e.preventDefault();
    var a=pointers[ids[0]],b=pointers[ids[1]];
    var d=Math.hypot(a.x-b.x,a.y-b.y);
    var mid={x:(a.x+b.x)/2,y:(a.y+b.y)/2};
    var ang=Math.atan2(b.y-a.y,b.x-a.x);
    var dAng=ang-pinchAngle;
    while(dAng>Math.PI)dAng-=Math.PI*2;
    while(dAng<-Math.PI)dAng+=Math.PI*2;
    /* anchor: world point under the old midpoint stays under the
       fingers through twist + pinch + two-finger pan combined */
    var gOld=pinchMid?groundAt(pinchMid.x,pinchMid.y):null;
    if(d>40&&Math.abs(dAng)>0.002){
      /* 1.3x gain: fingers at opposite screen edges have a large
         separation, so the same hand motion yields a smaller angle */
      cam.yaw+=dAng*1.3;cam.yawTarget=cam.yaw;
    }
    if(pinchDist>0&&d>0){
      var factor=1+(pinchDist/d-1)*0.75;
      cam.dist=Math.max(13,Math.min(54,cam.dist*factor));
    }
    applyCam();
    if(gOld){
      var gNew=groundAt(mid.x,mid.y);
      if(gNew){
        cam.target.x+=gOld.x-gNew.x;cam.target.z+=gOld.z-gNew.z;
        applyCam();
      }
    }
    pinchDist=d;pinchMid=mid;pinchAngle=ang;return;
  }
  if(rec.ui){
    /* manual panel scroll (touch-action:none everywhere so the
       browser never steals the second finger for native pan) */
    if(rec.scroll&&rec.moved>6){
      if(rec.scroll.axis==='y')rec.scroll.el.scrollTop-=mdy;
      else rec.scroll.el.scrollLeft-=mdx;
    }
    return;
  }
  if(panStart&&downInfo){
    var dx=lp.x-panStart.x,dy=lp.y-panStart.y;
    if(!downInfo.moved&&Math.hypot(dx,dy)>12){
      downInfo.moved=true;state.follow=null;
      panStart={x:lp.x,y:lp.y,tx:cam.target.x,tz:cam.target.z};
      dx=0;dy=0;
    }
    if(downInfo.moved){
      var scale=2*cam.dist*Math.tan(camera.fov*Math.PI/360)*camera.aspect/view.w;
      var r=camRight(),u=camUpGround(),k=dy*scale/Math.sin(cam.pitch);
      cam.target.x=panStart.tx-dx*scale*r.x+k*u.x;
      cam.target.z=panStart.tz-dx*scale*r.z+k*u.z;
      applyCam();
    }
  }
},{passive:false});
export function endPointer(e){
  if(rotateDrag&&e.pointerId===rotateDrag.id){rotateDrag=null;return;}
  var rec=pointers[e.pointerId];
  if(!rec)return;
  var wasGesture=Object.keys(pointers).length>=2;
  /* 900ms: slow phones / busy frames can delay pointerup delivery;
     drag is already excluded by the moved flag */
  var wasTap=!rec.ui&&downInfo&&!downInfo.moved&&
    performance.now()-downInfo.t<900;
  if(wasGesture||(rec.ui&&rec.moved>14))
    suppressClickUntil=performance.now()+350;
  delete pointers[e.pointerId];
  var ids=Object.keys(pointers);
  if(ids.length===1){
    var p=pointers[ids[0]];
    if(p.ui){downInfo=null;panStart=null;}
    else{
      downInfo={x:p.x,y:p.y,t:0,moved:true};
      panStart={x:p.x,y:p.y,tx:cam.target.x,tz:cam.target.z};
    }
    pinchDist=0;pinchMid=null;
  }else if(ids.length===0){panStart=null;pinchDist=0;pinchMid=null;downInfo=null;}
  if(wasTap){var lp=toLogical(e.clientX,e.clientY);handleTap(lp.x,lp.y);}
}
window.addEventListener('pointerup',endPointer);
window.addEventListener('pointercancel',function(e){
  if(Object.keys(pointers).length>=2)
    suppressClickUntil=performance.now()+350;
  delete pointers[e.pointerId];downInfo=null;panStart=null;
  pinchDist=0;pinchMid=null;rotateDrag=null;
});
el.addEventListener('wheel',function(e){
  e.preventDefault();
  state.follow=null;
  var lp=toLogical(e.clientX,e.clientY);
  zoomAt(lp.x,lp.y,e.deltaY>0?1.09:0.92);
},{passive:false});
function onResize(){
  applyViewport();
  camera.aspect=view.w/Math.max(1,view.h);
  camera.updateProjectionMatrix();
  renderer.setSize(view.w,view.h);
  setPointScale();
  applyCam();
}
window.addEventListener('resize',onResize);
/* rotation fires orientationchange before the new size settles on some
   WebViews; re-apply after a beat so aspect/renderer match landscape */
window.addEventListener('orientationchange',function(){
  onResize();setTimeout(onResize,120);setTimeout(onResize,400);
});
if(window.screen&&screen.orientation&&screen.orientation.addEventListener)
  screen.orientation.addEventListener('change',function(){setTimeout(onResize,60);});
/* No fullscreen/orientation-lock attempt: the Muse container is
   portrait-locked and lock() is a no-op there. Portrait phones get
   forced-landscape rendering instead (core/Viewport.js rotates #app),
   which works the same in browser, WebView and APK. */
export var prevSpeed=1;
window.addEventListener('keydown',function(e){
  if(!state.started){
    if(e.key===' '||e.key==='Enter'){e.preventDefault();$('startBtn').click();}
    return;
  }
  if(e.key==='1')setTool('select');
  else if(e.key==='2')setTool('mark');
  else if(e.key==='3')setTool('build');
  else if(e.key===' '){
    e.preventDefault();
    if(state.speed===0)setSpeed(prevSpeed);
    else{prevSpeed=state.speed;setSpeed(0);}
  }
  else if(e.key==='Escape'){
    if(state.buildType){
      state.buildType=null;state.ghostTile=null;resetBuildDir();removeGhost();renderTray();
    }else if(state.selected)clearSelection();
    else setTool('select');
  }
  else if(e.key==='q'||e.key==='Q'){rotateCamBy(Math.PI/4);}
  else if(e.key==='e'||e.key==='E'){rotateCamBy(-Math.PI/4);}
  else if(e.key==='ArrowLeft'||e.key==='a'||e.key==='ArrowRight'||e.key==='d'||
          e.key==='ArrowUp'||e.key==='w'||e.key==='ArrowDown'||e.key==='s'){
    state.follow=null;
    var r=camRight(),u=camUpGround(),mx=0,mz=0;
    if(e.key==='ArrowLeft'||e.key==='a'){mx-=r.x*2;mz-=r.z*2;}
    if(e.key==='ArrowRight'||e.key==='d'){mx+=r.x*2;mz+=r.z*2;}
    if(e.key==='ArrowUp'||e.key==='w'){mx+=u.x*2;mz+=u.z*2;}
    if(e.key==='ArrowDown'||e.key==='s'){mx-=u.x*2;mz-=u.z*2;}
    cam.target.x+=mx;cam.target.z+=mz;applyCam();
  }
});

$('startBtn').addEventListener('click',function(){
  audio();sfx('select');state.started=true;
  $('start').style.display='none';
  setTool('mark');
  toast('先标记些资源，或直接规划一张床');
});

