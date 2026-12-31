import { DEMOLISH_T, MARK_Y, YIELD } from '../content/definitions.js';
import { blocked, colonists, dying, fires, state, world } from '../core/World.js';
import { cone } from '../rendering/Effects.js';
import { makeRing } from '../rendering/EntityRenderer.js';
import { scene } from '../rendering/SceneManager.js';
import { cancelFuelJob } from './EnvironmentSystem.js';
import { wakeUp } from './NeedSystem.js';
import { updateObjective } from '../ui/HUD.js';
import { clearSelection } from '../ui/SelectionPanel.js';
import { refreshWallsAround } from '../world/Building.js';
import { key, tileToWorld, unregisterPick } from '../world/Grid.js';

export function addJobMarker(obj,color){
  var ring=makeRing(color,0.58),w=tileToWorld(obj.gx,obj.gz);
  ring.position.set(w.x,0.05,w.z);scene.add(ring);obj.ring=ring;
  var mk=cone(0.17,0.38,color,w.x,MARK_Y[obj.type]||1.3,w.z,4);
  mk.material=new THREE.MeshStandardMaterial({color:color,emissive:color,
    emissiveIntensity:0.55,roughness:0.6});
  mk.rotation.x=Math.PI;mk.castShadow=false;
  mk.userData.baseY=MARK_Y[obj.type]||1.3;
  scene.add(mk);obj.marker=mk;
}
export function clearJobMarker(obj){
  if(obj.ring){scene.remove(obj.ring);obj.ring=null;}
  if(obj.marker){scene.remove(obj.marker);obj.marker=null;}
}
export function releaseWorkers(kind,obj,status){
  world.jobs=world.jobs.filter(function(j){return!(j.kind===kind&&j.obj===obj);});
  colonists.forEach(function(c){
    if(c.job&&c.job.kind===kind&&c.job.obj===obj){
      releaseJob(c);c.path=[];c.state='idle';c.idleT=0.2;c.status=status;
      c.mesh.rotation.x=0;
    }
  });
}
export function queueHarvest(obj){
  if(obj.marked||obj.clearing||!obj.built)return false;
  obj.marked=true;
  addJobMarker(obj,0xe8762a);
  world.jobs.push({kind:'harvest',obj:obj,claimedBy:null});
  state.stats.marked++;updateObjective();
  return true;
}
/* clear a resource with no yield: faster than harvesting, frees land */
export function queueClear(obj){
  if(obj.clearing||obj.marked||!obj.built||!YIELD[obj.type])return false;
  obj.clearing=true;
  addJobMarker(obj,0x9aa3a8);
  world.jobs.push({kind:'clear',obj:obj,claimedBy:null});
  return true;
}
export function cancelClear(obj){
  if(!obj.clearing)return;
  obj.clearing=false;
  clearJobMarker(obj);
  obj.group.rotation.z=0;
  var bs=obj.baseScale||1;obj.group.scale.set(bs,bs,bs);
  releaseWorkers('clear',obj,'清除已取消');
}
/* demolish a built wall/bed/campfire: colonist job, partial refund */
export function queueDemolish(obj){
  if(obj.demolish||!obj.built||!DEMOLISH_T[obj.type])return false;
  if(obj.type==='bed'&&obj.bedUser)wakeUp(obj.bedUser);
  if(obj.type==='campfire')cancelFuelJob(obj);
  obj.demolish=true;
  addJobMarker(obj,0xd94e3d);
  world.jobs.push({kind:'demolish',obj:obj,claimedBy:null});
  return true;
}
export function cancelDemolish(obj){
  if(!obj.demolish)return;
  obj.demolish=false;
  clearJobMarker(obj);
  obj.group.scale.set(1,1,1);
  releaseWorkers('demolish',obj,'拆除已取消');
}
/* shared removal: frees cells, updates fires/walls/selection */
export function removeObjectNow(obj,worker){
  var w=tileToWorld(obj.gx,obj.gz);
  clearJobMarker(obj);
  unregisterPick(obj.group);
  dying.push({group:obj.group,t:0,type:obj.type,blob:obj.blob,
    blobScale:obj.blob?obj.blob.scale.x:0.95,
    dir:worker?Math.atan2(w.x-worker.x,w.z-worker.z):0});
  obj.blob=null;
  if(blocked[key(obj.gx,obj.gz)]===obj)delete blocked[key(obj.gx,obj.gz)];
  if(obj.type==='bed'&&blocked[key(obj.gx,obj.gz+1)]===obj)
    delete blocked[key(obj.gx,obj.gz+1)];
  var fi=fires.indexOf(obj);if(fi>=0)fires.splice(fi,1);
  if(obj.type==='campfire')obj.fuelHours=0;
  if(obj.bedUser){var u=obj.bedUser;obj.bedUser=null;
    if(u.sleepObj===obj)u.sleepObj=null;}
  world.jobs=world.jobs.filter(function(j){return j.obj!==obj;});
  world.objects=world.objects.filter(function(o){return o!==obj;});
  if(obj.type==='wall')refreshWallsAround(obj.gx,obj.gz);
  if(state.selected&&state.selected.obj===obj)clearSelection();
  updateObjective();
}
export function releaseJob(c){
  if(c.job&&c.job.claimedBy===c)c.job.claimedBy=null;
  c.job=null;
}
export function unmark(obj){
  obj.marked=false;
  clearJobMarker(obj);
  obj.group.rotation.z=0;
  var bs=obj.baseScale||1;obj.group.scale.set(bs,bs,bs);
  releaseWorkers('harvest',obj,'标记已取消');
}

/* colonist AI */
