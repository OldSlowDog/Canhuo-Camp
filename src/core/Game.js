import { audioState, audioStats, updateAudio, voiceGroups } from '../audio/AudioManager.js';
import { applyDaylight, phaseName } from './TimeSystem.js';
import { RES, blocked, colonists, dying, fires, state, water, world } from './World.js';
import { DBG, dbgFrame, dbgJobDesc, dbgPanelOpen, dbgPerf, dbgSet, soundLog } from '../debug/DebugOverlay.js';
import { initColonists } from '../entities/Colonist.js';
import { initWorldObjects } from '../entities/EntityManager.js';
import { toLogical, toPhysical, view } from './Viewport.js';
import { groundAt, handleTap, setSpeed } from '../input/InputController.js';
import { applyCam, cam, camera, resetNorth, rotateCamBy } from '../rendering/CameraController.js';
import { updateFloats } from '../rendering/Effects.js';
import { selRing } from '../rendering/EntityRenderer.js';
import { renderer, scene } from '../rendering/SceneManager.js';
import { cancelBlueprint, finishBuild, placeBlueprint } from '../systems/ConstructionSystem.js';
import { checkFuelJobs, fuelDays, fuelJobFor, setFuelTarget, updateAmbient, updateFuel, updateLighting } from '../systems/EnvironmentSystem.js';
import { cancelDemolish, queueClear, queueDemolish, queueHarvest } from '../systems/JobSystem.js';
import { updateColonist } from '../systems/NeedSystem.js';
import { build, makeGhost, removeGhost, setTool } from '../ui/BuildMenu.js';
import { $, initChips, toast, updateChips, updateObjective, updateResources } from '../ui/HUD.js';
import { refreshInfo, select } from '../ui/SelectionPanel.js';
import { wallMaskAt } from '../world/Building.js';
import { key, tileToWorld, worldToTile } from '../world/Grid.js';
import { passable } from '../world/Pathfinder.js';
import { initTerrain, terrain } from '../world/Terrain.js';

/* instrumentation for verification (no gameplay effect) */
function installDebugHooks(){
window.__campDebug={
  state:DBG,log:soundLog,set:dbgSet,
  openPanel:function(){dbgPanelOpen(true);},
  closePanel:function(){dbgPanelOpen(false);},
  setSpeed:setSpeed,
  setHour:function(h){state.hour=h;},
  setNeeds:function(food,rest){colonists.forEach(function(c){if(food!=null)c.needs.food=food;if(rest!=null)c.needs.rest=rest;});},
  setCam:function(gx,gz,dist){
    var w=tileToWorld(gx,gz);cam.target.set(w.x,0,w.z);
    if(dist)cam.dist=dist;applyCam();
  },
  yaw:function(){
    return{yaw:cam.yaw,target:cam.yawTarget,
      deg:((cam.yaw*180/Math.PI)%360+360)%360,
      camX:camera.position.x,camZ:camera.position.z,
      tx:cam.target.x,tz:cam.target.z,dist:cam.dist};
  },
  setYaw:function(deg,snap){
    cam.yawTarget=deg*Math.PI/180;
    if(snap){cam.yaw=cam.yawTarget;applyCam();}
    return cam.yawTarget;
  },
  rotateBy:function(deg){rotateCamBy(deg*Math.PI/180);},
  resetNorth:function(){resetNorth();},
  tapAt:function(px,py){handleTap(px,py);},
  viewport:function(){return{rotated:view.rotated,vw:view.vw,vh:view.vh,
    w:view.w,h:view.h,aspect:camera.aspect,
    canvasW:renderer.domElement.width,canvasH:renderer.domElement.height};},
  toLogical:function(px,py){return toLogical(px,py);},
  toPhysical:function(x,y){return toPhysical(x,y);},
  groundAt:function(px,py){
    var g=groundAt(px,py);
    return g?{x:g.x,z:g.z,tile:worldToTile(g.x,g.z)}:null;
  },
  walls:function(){
    return world.objects.filter(function(o){return o.type==='wall';})
      .map(function(o){
        var m=wallMaskAt(o.gx,o.gz);
        return{gx:o.gx,gz:o.gz,built:o.built,mask:m.mask,diag:m.diag,
          sig:o.wallSig,meshes:o.group.children.length};
      });
  },
  placeWall:function(gx,gz){return placeBlueprint('wall',gx,gz);},
  buildWall:function(gx,gz){
    var b=blocked[key(gx,gz)];
    if(b&&b.type==='wall'){
      if(!b.built){finishBuild(b);
        world.jobs=world.jobs.filter(function(j){return j.obj!==b;});}
      return true;
    }
    if(!placeBlueprint('wall',gx,gz))return false;
    b=blocked[key(gx,gz)];finishBuild(b);
    world.jobs=world.jobs.filter(function(j){return j.obj!==b;});
    return true;
  },
  cancelWallAt:function(gx,gz){
    var b=blocked[key(gx,gz)];
    if(b&&b.type==='wall'&&!b.built){cancelBlueprint(b);return true;}
    return false;
  },
  ghostWall:function(gx,gz){
    state.tool='build';state.buildType='wall';
    state.ghostTile={gx:gx,gz:gz};makeGhost();
  },
  clearGhost:function(){
    removeGhost();state.buildType=null;state.ghostTile=null;
  },
  /* object-interaction verification helpers */
  listObjects:function(){
    var counts={};
    world.objects.forEach(function(o){
      var k=o.type+(o.built?'':':blueprint');
      counts[k]=(counts[k]||0)+1;
    });
    return{counts:counts,total:world.objects.length,
      blocked:Object.keys(blocked).length,
      water:Object.keys(water).length,fires:fires.length,
      items:world.objects.map(function(o){
        return{type:o.type,gx:o.gx,gz:o.gz,built:o.built,
          marked:!!o.marked,clearing:!!o.clearing,demolish:!!o.demolish};
      })};
  },
  objAt:function(gx,gz){
    var b=blocked[key(gx,gz)];
    return (b&&b.type)?b:null;
  },
  markAt:function(gx,gz){
    var b=blocked[key(gx,gz)];
    return (b&&b.type)?queueHarvest(b):false;
  },
  clearAt:function(gx,gz){
    var b=blocked[key(gx,gz)];
    return (b&&b.type)?queueClear(b):false;
  },
  demolishAt:function(gx,gz){
    var b=blocked[key(gx,gz)];
    return (b&&b.type)?queueDemolish(b):false;
  },
  cancelDemolishAt:function(gx,gz){
    var b=blocked[key(gx,gz)];
    if(b&&b.type&&b.demolish){cancelDemolish(b);return true;}
    return false;
  },
  placeAt:function(type,gx,gz){return placeBlueprint(type,gx,gz);},
  finishAt:function(gx,gz){
    var b=blocked[key(gx,gz)];
    if(b&&b.type&&!b.built){finishBuild(b);
      world.jobs=world.jobs.filter(function(j){return j.obj!==b;});return true;}
    return false;
  },
  cancelBlueprintAt:function(gx,gz){
    var b=blocked[key(gx,gz)];
    if(b&&b.type&&!b.built){cancelBlueprint(b);return true;}
    return false;
  },
  fires:function(){
    return fires.map(function(o){
      return{gx:o.gx,gz:o.gz,built:o.built,fuelHours:o.fuelHours,
        fuelDays:fuelDays(o),target:o.fuelTarget,
        fuelJob:!!fuelJobFor(o),
        fuelClaimedBy:(fuelJobFor(o)&&fuelJobFor(o).claimedBy)
          ?fuelJobFor(o).claimedBy.name:null};
    });
  },
  setFuelDays:function(gx,gz,days){
    var b=blocked[key(gx,gz)];
    if(b&&b.type==='campfire'){
      b.fuelHours=Math.max(0,Math.min(20,days))*24;
      b.warnedLow=false;checkFuelJobs();
      return fuelDays(b);
    }
    return null;
  },
  setFuelTarget:function(gx,gz,v){
    var b=blocked[key(gx,gz)];
    return(b&&b.type==='campfire')?setFuelTarget(b,v):null;
  },
  setWood:function(n){
    RES.wood=Math.max(0,Math.round(n));updateResources();
    checkFuelJobs();return RES.wood;
  },
  ghostState:function(){
    if(!build.ghost)return null;
    var lab=build.ghost.getObjectByName('glabel');
    return{type:state.buildType,tile:state.ghostTile,
      label:lab?lab.userData.labelKey:null};
  },
  selectAt:function(gx,gz){
    setTool('select');
    var b=blocked[key(gx,gz)];
    if(b&&b.type){select({kind:'object',obj:b});return b.type;}
    var w=tileToWorld(gx,gz);
    select({kind:'terrain',gx:gx,gz:gz,water:!!water[key(gx,gz)],
      x:w.x,z:w.z});
    return water[key(gx,gz)]?'pond':'terrain';
  },
  passableAt:function(gx,gz){return passable(gx,gz);},
  start:function(){if(!state.started)$('startBtn').click();},
  snapshot:function(){
    return{day:state.day,hour:state.hour,speed:state.speed,started:state.started,
      res:{wood:RES.wood,stone:RES.stone,food:RES.food},
      stats:{marked:state.stats.marked,built:state.stats.built,
        harvested:state.stats.harvested},
      jobs:world.jobs.map(dbgJobDesc),
      colonists:colonists.map(function(c){
        return{name:c.name,state:c.state,status:c.status,gx:c.gx,gz:c.gz,
          pathLen:c.path?c.path.length:0,
          needs:{food:Math.round(c.needs.food),rest:Math.round(c.needs.rest),
            mood:Math.round(c.needs.mood)}};
      }),
      fires:fires.map(function(o){
        return{gx:o.gx,gz:o.gz,fuelDays:fuelDays(o),
          target:o.fuelTarget,fuelJob:!!fuelJobFor(o)};}),
      objects:world.objects.length,blocked:Object.keys(blocked).length,
      beds:world.objects.filter(function(o){return o.type==='bed'&&o.built;}).length,
      blueprints:world.objects.filter(function(o){return!o.built;}).length,
      perf:{fps:Math.round(dbgPerf.fps),calls:renderer.info.render.calls,
        triangles:renderer.info.render.triangles},
      audio:{groups:voiceGroups.length,active:audioState.activeVoices,
        dropped:audioStats.dropped,stolen:audioStats.stolen,
        clip:audioStats.clip,lastSteal:audioStats.lastSteal||null,
        logLen:soundLog.length}};
  }
};
}
/* main loop */
export var last=performance.now(),hudT=0,announcedNight=false,announcedDawn=false,announcedAllSleep=false;
export function frame(now){
  requestAnimationFrame(frame);
  try{
    var rawDt=Math.min(0.05,(now-last)/1000);last=now;
    var dt=rawDt*state.speed*(state.started?1:0.35);
    if(dt>0){
      state.hour+=dt*(24/300);
      if(state.hour>=24){
        state.hour-=24;state.day++;
        toast('第 '+state.day+' 天 · 营地还在');updateObjective();
      }
      if(state.hour>19.6&&!announcedNight){
        announcedNight=true;announcedDawn=false;
        toast('夜幕降临，殖民者会找地方休息');
      }
      if(state.hour>6.4&&state.hour<8&&!announcedDawn){
        announcedDawn=true;announcedNight=false;announcedAllSleep=false;
        toast('天亮了，新的一天开始');
      }
      colonists.forEach(function(c){updateColonist(c,dt);});
      world.objects.forEach(function(o){
        if(!o.built){
          var pulse=1+Math.sin(now*0.004)*0.02,prog=o.progress||0;
          o.group.scale.set(pulse,0.3+0.7*prog,pulse);
          if(o.mats)o.mats.forEach(function(m){m.opacity=0.38+0.5*prog;});
        }else if(o.group.scale.y<1&&!o.marked&&!o.clearing&&!o.demolish){
          o.group.scale.y=Math.min(1,o.group.scale.y+rawDt*2.4);
        }
        if(o.ring)o.ring.rotation.z+=rawDt*0.8;
        if(o.marker){
          o.marker.position.y=o.marker.userData.baseY+Math.sin(now*0.005+o.gx)*0.14;
          o.marker.rotation.y+=rawDt*2.2;
        }
      });
      for(var di=dying.length-1;di>=0;di--){
        var d=dying[di];d.t+=dt;
        if(d.type==='tree'){
          d.group.rotation.z=-Math.min(1.35,d.t*d.t*3.4);
          d.group.position.y=-Math.max(0,d.t-0.45)*0.9;
        }else{
          var ds=Math.max(0.01,1-d.t*2.2);
          d.group.scale.set(ds,ds,ds);
        }
        if(d.blob){
          var bs=Math.max(0.01,1-d.t*1.5)*(d.blobScale||0.95);
          d.blob.scale.set(bs,bs,1);
        }
        if(d.t>0.75){
          scene.remove(d.group);
          if(d.blob)scene.remove(d.blob);
          dying.splice(di,1);
        }
      }
      if(!announcedAllSleep&&(state.hour>20||state.hour<5)&&
          colonists.every(function(c){return c.state==='sleep';})){
        announcedAllSleep=true;
        toast('全员休息中，可以点 ▶▶ 加速到天亮');
      }
      if(state.started)updateFuel(dt*(24/300));
    }
    applyDaylight();
    /* ambient life runs on real time: alive even when sim is paused */
    updateAmbient(rawDt,now);
    updateAudio(rawDt);
    updateLighting(now,rawDt);
    if(Math.abs(cam.yawTarget-cam.yaw)>0.0004){
      cam.yaw+=(cam.yawTarget-cam.yaw)*Math.min(1,rawDt*7);
      if(Math.abs(cam.yawTarget-cam.yaw)<=0.0004)cam.yaw=cam.yawTarget;
      applyCam();
    }
    if(state.follow){
      cam.target.x+=(state.follow.x-cam.target.x)*Math.min(1,rawDt*5);
      cam.target.z+=(state.follow.z-cam.target.z)*Math.min(1,rawDt*5);
      applyCam();
    }
    if(state.selected){
      var sx,sz,rsx=1,rsz=1,sel2=state.selected;
      if(sel2.kind==='colonist'){sx=sel2.c.x;sz=sel2.c.z;}
      else if(sel2.kind==='terrain'){
        sx=sel2.x;sz=sel2.z;
        if(sel2.water){sx=terrain.pondCenter.x;sz=terrain.pondCenter.z;rsx=rsz=3.4;}
      }else{
        var w=tileToWorld(sel2.obj.gx,sel2.obj.gz);sx=w.x;sz=w.z;
        if(sel2.obj.type==='bed'){sz+=0.5;rsz=1.85;}
        if(sel2.obj.type==='tree'){rsx=rsz=1.35;}
      }
      selRing.position.set(sx,0.045,sz);
      var rs=1+Math.sin(now*0.005)*0.05;
      selRing.scale.set(rs*rsx,rs*rsz,1);
    }
    if(build.ghost){
      var gp=0.5+0.5*Math.sin(now*0.006);
      var gr=build.ghost.getObjectByName('gring');
      if(gr)gr.material.opacity=0.6+0.4*gp;
      var go=build.ghost.getObjectByName('goutline');
      if(go)go.material.opacity=0.5+0.5*gp;
    }
    updateFloats(rawDt);
    hudT+=rawDt;
    if(hudT>0.4){
      hudT=0;
      var hh=Math.floor(state.hour),mm=Math.floor((state.hour-hh)*60);
      $('clock').innerHTML='第'+state.day+'天 '+
        String(hh).padStart(2,'0')+':'+String(mm).padStart(2,'0')+
        ' <small>'+phaseName(state.hour)+'</small>';
      updateChips();
      if(state.selected)refreshInfo();
      updateObjective();
    }
    var dbgRenderT0=performance.now();
    renderer.render(scene,camera);
    dbgFrame(rawDt,now,performance.now()-dbgRenderT0);
  }catch(err){
    var e=document.getElementById('err');
    e.style.display='block';e.textContent='出错了：'+err.message;
  }
}

export function startGame(){
  /* init order preserves the deterministic RNG sequence (map layout) */
  initTerrain();
  initWorldObjects();
  initColonists();
  initChips();
  installDebugHooks();
  updateResources();updateObjective();applyDaylight();updateChips();
  requestAnimationFrame(frame);
}
