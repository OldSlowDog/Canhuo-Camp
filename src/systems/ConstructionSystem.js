/* Blueprint placement / cancellation / completion. */
import { sfx } from '../audio/AudioManager.js';
import { COSTS, NAMES } from '../content/definitions.js';
import { bus } from '../core/EventBus.js';
import { H, RES, W, blocked, colonists, fires, state, world } from '../core/World.js';
import { addObject } from '../entities/EntityManager.js';
import { burst, floatText } from '../rendering/Effects.js';
import { MODEL_FACTORIES, addBlobFor } from '../rendering/EntityRenderer.js';
import { scene } from '../rendering/SceneManager.js';
import { releaseJob } from './JobSystem.js';
import { toast, updateObjective, updateResources } from '../ui/HUD.js';
import { clearSelection, refreshInfo } from '../ui/SelectionPanel.js';
import { clearWallChildren, makeWall, refreshWall, refreshWallsAround, wallMaskAt } from '../world/Building.js';
import { key, registerPick, tileToWorld, unregisterPick } from '../world/Grid.js';

export function placeBlueprint(type,gx,gz){
  if(gx<1||gz<1||gx>=W-1||gz>=H-1){toast('这里太靠边缘了');sfx('deny');return false;}
  if(blocked[key(gx,gz)]){toast('这里被占住了，换个位置');sfx('deny');return false;}
  if(type==='bed'&&(blocked[key(gx,gz+1)]||gz+1>=H-1)){toast('床需要前后两格空地');sfx('deny');return false;}
  var maker=MODEL_FACTORIES[type];
  var winfo=type==='wall'?wallMaskAt(gx,gz):null;
  var group=type==='wall'?makeWall(true,winfo,gx,gz):maker(true),mats=[];
  if(type==='wall'){
    var wm=group.userData.wallMat;
    wm.transparent=true;wm.opacity=0.4;mats=[wm];
  }else group.traverse(function(o){
    if(o.isMesh){o.material=o.material.clone();o.material.transparent=true;
      o.material.opacity=0.4;o.castShadow=false;mats.push(o.material);}
  });
  var obj=addObject(type,gx,gz,group,{built:false});
  obj.mats=mats;
  if(type==='wall')obj.wallSig=winfo.mask+'/'+winfo.diag+'/0';
  addBlobFor(obj);
  blocked[key(gx,gz)]=obj;
  if(type==='bed')blocked[key(gx,gz+1)]=obj;
  /* neighbors grow/shrink their arms to meet the new blueprint */
  if(type==='wall')refreshWallsAround(gx,gz);
  world.jobs.push({kind:'build',obj:obj,claimedBy:null});
  burst(obj,'#2e9fd8',10);
  toast('已规划'+NAMES[type]+'，殖民者会来施工');
  return true;
}
export function cancelBlueprint(obj){
  if(obj.built)return;
  if(obj.paid){
    var cost=COSTS[obj.type];
    for(var k in cost)RES[k]+=cost[k];
    updateResources();
  }
  world.jobs=world.jobs.filter(function(j){return!(j.kind==='build'&&j.obj===obj);});
  colonists.forEach(function(c){
    if(c.job&&c.job.kind==='build'&&c.job.obj===obj){
      releaseJob(c);c.path=[];c.state='idle';c.idleT=0.2;c.status='蓝图已取消';
    }
  });
  unregisterPick(obj.group);scene.remove(obj.group);
  if(obj.type==='wall')clearWallChildren(obj.group);
  if(obj.blob){scene.remove(obj.blob);obj.blob=null;}
  if(blocked[key(obj.gx,obj.gz)]===obj)delete blocked[key(obj.gx,obj.gz)];
  if(obj.type==='bed'&&blocked[key(obj.gx,obj.gz+1)]===obj)delete blocked[key(obj.gx,obj.gz+1)];
  world.objects=world.objects.filter(function(o){return o!==obj;});
  /* neighbors lose the arm that met the cancelled blueprint */
  if(obj.type==='wall')refreshWallsAround(obj.gx,obj.gz);
  if(state.selected&&state.selected.obj===obj)clearSelection();
  var cw=tileToWorld(obj.gx,obj.gz);
  sfx('cancel',{x:cw.x,z:cw.z});
  toast('已取消'+NAMES[obj.type]+'蓝图'+(obj.paid?'，材料已退回':''));
}
export function finishBuild(obj){
  var w=tileToWorld(obj.gx,obj.gz);
  if(obj.type==='wall'){
    /* same group, rebuilt in built materials with current
       connections; neighbors re-checked in case anything drifted */
    obj.built=true;obj.progress=1;
    refreshWall(obj,true);
    obj.group.scale.set(1,0.01,1);
    refreshWallsAround(obj.gx,obj.gz);
  }else{
    unregisterPick(obj.group);scene.remove(obj.group);
    var maker=MODEL_FACTORIES[obj.type];
    obj.group=maker(false);
    obj.group.position.set(w.x,0,w.z);
    obj.group.scale.set(1,0.01,1);
    scene.add(obj.group);
    obj.built=true;obj.progress=1;
    addBlobFor(obj);
    registerPick(obj.group,{kind:'object',obj:obj});
    if(obj.type==='campfire'){fires.push(obj);obj.fuelHours=24;obj.warnedLow=false;}
  }
  state.stats.built++;
  burst(obj,'#ffb84d',16);
  floatText(w.x,1.6,w.z,NAMES[obj.type]+' 建成','#ffb84d');
  sfx('done',{x:w.x,z:w.z});updateObjective();refreshInfo();
  bus.emit('build:finished',{obj:obj});
}
