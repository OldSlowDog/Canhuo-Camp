import { audio, sfx } from '../audio/AudioManager.js';
import { MARKVERB, YIELD } from '../content/definitions.js';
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
  raycaster.setFromCamera(new THREE.Vector2((px/innerWidth)*2-1,-(py/innerHeight)*2+1),camera);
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
    var sx=(v.x*0.5+0.5)*innerWidth,sy=(-v.y*0.5+0.5)*innerHeight;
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
  raycaster.setFromCamera(new THREE.Vector2((px/innerWidth)*2-1,-(py/innerHeight)*2+1),camera);
  var v=new THREE.Vector3();
  return raycaster.ray.intersectPlane(groundPlane,v)?v:null;
}
export function zoomAt(px,py,factor){
  var g0=groundAt(px,py);
  cam.dist=Math.max(13,Math.min(42,cam.dist*factor));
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
el.addEventListener('pointerdown',function(e){
  try{el.setPointerCapture(e.pointerId);}catch(err){}
  if(e.pointerType==='mouse'&&(e.button===1||e.button===2)){
    rotateDrag={id:e.pointerId,x:e.clientX};
    downInfo=null;panStart=null;state.follow=null;
    return;
  }
  pointers[e.pointerId]={x:e.clientX,y:e.clientY};
  var ids=Object.keys(pointers);
  if(ids.length===1){
    downInfo={x:e.clientX,y:e.clientY,t:performance.now(),moved:false};
    panStart={x:e.clientX,y:e.clientY,tx:cam.target.x,tz:cam.target.z};
  }else if(ids.length===2){
    var a=pointers[ids[0]],b=pointers[ids[1]];
    pinchDist=Math.hypot(a.x-b.x,a.y-b.y);
    pinchMid={x:(a.x+b.x)/2,y:(a.y+b.y)/2};
    pinchAngle=Math.atan2(b.y-a.y,b.x-a.x);
    downInfo=null;panStart=null;state.follow=null;
  }
});
el.addEventListener('pointermove',function(e){
  if(rotateDrag&&e.pointerId===rotateDrag.id){
    var rdx=e.clientX-rotateDrag.x;rotateDrag.x=e.clientX;
    cam.yaw+=rdx*0.008;cam.yawTarget=cam.yaw;applyCam();
    return;
  }
  if(!pointers[e.pointerId])return;
  pointers[e.pointerId]={x:e.clientX,y:e.clientY};
  var ids=Object.keys(pointers);
  if(ids.length===2){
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
      cam.yaw+=dAng;cam.yawTarget=cam.yaw;
    }
    if(pinchDist>0&&d>0){
      var factor=1+(pinchDist/d-1)*0.75;
      cam.dist=Math.max(13,Math.min(42,cam.dist*factor));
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
  if(panStart&&downInfo){
    var dx=e.clientX-panStart.x,dy=e.clientY-panStart.y;
    if(!downInfo.moved&&Math.hypot(dx,dy)>12){
      downInfo.moved=true;state.follow=null;
      panStart={x:e.clientX,y:e.clientY,tx:cam.target.x,tz:cam.target.z};
      dx=0;dy=0;
    }
    if(downInfo.moved){
      var scale=2*cam.dist*Math.tan(camera.fov*Math.PI/360)*camera.aspect/innerWidth;
      var r=camRight(),u=camUpGround(),k=dy*scale/Math.sin(cam.pitch);
      cam.target.x=panStart.tx-dx*scale*r.x+k*u.x;
      cam.target.z=panStart.tz-dx*scale*r.z+k*u.z;
      applyCam();
    }
  }
});
export function endPointer(e){
  if(rotateDrag&&e.pointerId===rotateDrag.id){rotateDrag=null;return;}
  var wasTap=downInfo&&!downInfo.moved&&performance.now()-downInfo.t<600;
  delete pointers[e.pointerId];
  var ids=Object.keys(pointers);
  if(ids.length===1){
    var p=pointers[ids[0]];
    downInfo={x:p.x,y:p.y,t:0,moved:true};
    panStart={x:p.x,y:p.y,tx:cam.target.x,tz:cam.target.z};
    pinchDist=0;pinchMid=null;
  }else if(ids.length===0){panStart=null;pinchDist=0;pinchMid=null;downInfo=null;}
  if(wasTap)handleTap(e.clientX,e.clientY);
}
el.addEventListener('pointerup',endPointer);
el.addEventListener('pointercancel',function(e){
  delete pointers[e.pointerId];downInfo=null;panStart=null;
  pinchDist=0;pinchMid=null;rotateDrag=null;
});
el.addEventListener('wheel',function(e){
  e.preventDefault();
  state.follow=null;
  zoomAt(e.clientX,e.clientY,e.deltaY>0?1.09:0.92);
},{passive:false});
function onResize(){
  camera.aspect=innerWidth/Math.max(1,innerHeight);
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth,innerHeight);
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
/* landscape-first: on touch devices try fullscreen + orientation lock
   from the start tap (user gesture). Space/WebView usually refuses —
   fail silently, the rotate hint covers portrait instead. */
function tryLandscapeLock(){
  try{
    if(!window.matchMedia('(pointer:coarse)').matches&&innerWidth>=1024)return;
    var el=document.documentElement;
    var lock=function(){
      try{
        if(screen.orientation&&screen.orientation.lock)
          screen.orientation.lock('landscape').catch(function(){});
      }catch(e){}
    };
    if(el.requestFullscreen){
      var p=el.requestFullscreen();
      if(p&&p.then)p.then(lock).catch(lock);else lock();
    }else lock();
  }catch(e){}
}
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
  tryLandscapeLock();
  audio();sfx('select');state.started=true;
  $('start').style.display='none';
  setTool('mark');
  toast('先标记些资源，或直接规划一张床');
});

