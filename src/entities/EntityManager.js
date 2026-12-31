import { CAMP, H, W, blocked, fires, rnd, world } from '../core/World.js';
import { addBlobFor, makeBerry, makeCampfire, makeRock, makeTree } from '../rendering/EntityRenderer.js';
import { scene } from '../rendering/SceneManager.js';
import { key, registerPick, tileToWorld } from '../world/Grid.js';

export function addObject(type,gx,gz,group,opts){
  opts=opts||{};
  var w=tileToWorld(gx,gz);
  group.position.set(w.x,0,w.z);
  scene.add(group);
  var obj={type:type,gx:gx,gz:gz,group:group,marked:false,built:opts.built!==false,
    progress:0,bedUser:null,ring:null,marker:null,paid:false,rot:0,baseScale:group.scale.x,
    fuelHours:type==='campfire'?24:0,warnedLow:false,
    fuelTarget:type==='campfire'?3:0,fuelNoWoodWarned:false};
  world.objects.push(obj);
  if(obj.built)blocked[key(gx,gz)]=obj;
  if(type==='bed'&&obj.built)blocked[key(gx,gz+1)]=obj;
  registerPick(group,{kind:'object',obj:obj});
  if(obj.built)addBlobFor(obj);
  if(type==='campfire'&&obj.built)fires.push(obj);
  return obj;
}
function scatter(){
  function free(gx,gz){
    if(gx<2||gz<2||gx>W-3||gz>H-3)return false;
    if(blocked[key(gx,gz)])return false;
    if(Math.abs(gx-CAMP.gx)<4&&Math.abs(gz-CAMP.gz)<4)return false;
    return true;
  }
  var placed=0,tries=0,gx,gz;
  while(placed<64&&tries<900){
    tries++;gx=2+Math.floor(rnd()*(W-4));gz=2+Math.floor(rnd()*(H-4));
    if(!free(gx,gz))continue;
    var edge=Math.min(gx,gz,W-1-gx,H-1-gz);
    if(edge>6&&rnd()<0.55)continue;
    addObject('tree',gx,gz,makeTree());placed++;
  }
  placed=0;tries=0;
  while(placed<16&&tries<500){
    tries++;gx=2+Math.floor(rnd()*(W-4));gz=2+Math.floor(rnd()*(H-4));
    if(!free(gx,gz))continue;
    addObject('rock',gx,gz,makeRock());placed++;
  }
  placed=0;tries=0;
  while(placed<12&&tries<500){
    tries++;gx=3+Math.floor(rnd()*(W-6));gz=3+Math.floor(rnd()*(H-6));
    if(!free(gx,gz))continue;
    addObject('berry',gx,gz,makeBerry());placed++;
  }
}
function camp(){
  /* no placeholder props: the only camp object is the real campfire */
  addObject('campfire',16,15,makeCampfire(false));
}

export function initWorldObjects(){ scatter(); camp(); }
