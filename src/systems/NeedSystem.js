import { sfx } from '../audio/AudioManager.js';
import { CLEAR_T, COSTS, DEMOLISH_T, MARKVERB, NAMES, REFUND, RESNAME, WORKT, YIELD } from '../content/definitions.js';
import { bus } from '../core/EventBus.js';
import { CAMP, H, RES, W, blocked, colonists, fires, rnd, state, world } from '../core/World.js';
import { burst, floatText, puff } from '../rendering/Effects.js';
import { finishBuild } from './ConstructionSystem.js';
import { addOneFuelWood, fuelDays } from './EnvironmentSystem.js';
import { clearJobMarker, releaseJob, removeObjectNow } from './JobSystem.js';
import { arrive, gotoPath } from './MovementSystem.js';
import { canAfford, costText } from './ResourceSystem.js';
import { toast, updateResources } from '../ui/HUD.js';
import { key, tileToWorld } from '../world/Grid.js';
import { adjacentTiles, findPath, findPathAny, passable, pathToObject } from '../world/Pathfinder.js';

export function needsUrgent(c){
  var h=state.hour;
  if(c.needs.food<32&&RES.food>=2)return'eat';
  if(((h>=17.5&&h<20.5)||(h>=6.5&&h<9))&&c.needs.food<58&&RES.food>=2)return'eat';
  if(c.needs.rest<22)return'sleep';
  if((h>=22.2||h<4.8)&&c.needs.rest<80)return'sleep';
  return null;
}
export function takeJob(c){
  var need=needsUrgent(c);
  if(c.job){
    if(world.jobs.indexOf(c.job)<0||c.job.claimedBy!==c)c.job=null;
    else if(need)releaseJob(c);
    else{
      var held=c.job,hp=pathToObject(c,held.obj);
      if(hp){
        gotoPath(c,hp,function(){startWork(c,held);},'继续干活');
        return true;
      }
      releaseJob(c);
    }
  }
  if(need==='eat'){startEat(c);return true;}
  if(need==='sleep'){startSleep(c);return true;}
  var open=world.jobs.filter(function(j){return!j.claimedBy;})
    .sort(function(a,b){
      return Math.hypot(a.obj.gx-c.gx,a.obj.gz-c.gz)-
             Math.hypot(b.obj.gx-c.gx,b.obj.gz-c.gz);
    });
  var waitMat=null;
  open.forEach(function(j){
    if(!waitMat&&j.kind==='build'&&!buildAffordable(j.obj))waitMat=j;
  });
  var cands=open.filter(function(j){
    return (j.kind!=='build'||buildAffordable(j.obj))&&
      (j.kind!=='fuel'||RES.wood>=1);
  }).slice(0,7);
  var best=null,bestPath=null,bestScore=1e9,unreachable=false;
  cands.forEach(function(j){
    var path=pathToObject(c,j.obj);
    if(!path){unreachable=true;return;}
    var score=path.length-(j.kind==='build'?1.5:((j.kind==='demolish'||j.kind==='fuel')?1:0));
    if(score<bestScore){bestScore=score;best=j;bestPath=path;}
  });
  if(best){
    best.claimedBy=c;c.job=best;
    var verb=best.kind==='harvest'?MARKVERB[best.obj.type]:
      (best.kind==='build'?'建造':(best.kind==='demolish'?'拆除':
      (best.kind==='fuel'?'添柴':'清除')));
    var what=(best.kind==='harvest'||best.kind==='clear')
      ?RESNAME[best.obj.type]:NAMES[best.obj.type];
    (function(job){gotoPath(c,bestPath,function(){startWork(c,job);},'前往'+verb+what);})(best);
    return true;
  }
  if(waitMat)c.status='等材料：'+costText(COSTS[waitMat.obj.type]);
  else if(unreachable)c.status='够不着标记的目标';
  else if(world.jobs.length)c.status='等其他人干完';
  return false;
}
export function buildAffordable(obj){return obj.paid||canAfford(COSTS[obj.type]);}
export function startWork(c,j){
  if(j.kind==='build'&&!j.obj.paid){
    if(!canAfford(COSTS[j.obj.type])){
      j.claimedBy=null;c.job=null;c.status='等材料：'+costText(COSTS[j.obj.type]);
      c.state='idle';c.idleT=1.2;return;
    }
    var cost=COSTS[j.obj.type];
    for(var k in cost)RES[k]-=cost[k];
    j.obj.paid=true;
    updateResources();
  }
  if(j.kind==='fuel'){
    c.state='work';c.workT=0;c.workDur=0.55;
    var fw=tileToWorld(j.obj.gx,j.obj.gz);
    c.face=Math.atan2(fw.x-c.x,fw.z-c.z);
    c.status='添柴中';
    return;
  }
  c.state='work';c.workT=0;
  c.workDur=(j.kind==='demolish'?DEMOLISH_T[j.obj.type]:
    (j.kind==='clear'?CLEAR_T:WORKT[j.obj.type]))/c.skill;
  var w=tileToWorld(j.obj.gx,j.obj.gz);
  c.face=Math.atan2(w.x-c.x,w.z-c.z);
  c.status=j.kind==='harvest'?(MARKVERB[j.obj.type]+'中'):
    (j.kind==='build'?('建造'+NAMES[j.obj.type]+'中'):
    (j.kind==='demolish'?('拆除'+NAMES[j.obj.type]+'中'):
      ('清除'+RESNAME[j.obj.type]+'中')));
}
export function finishWork(c,j){
  var obj=j.obj;
  world.jobs=world.jobs.filter(function(x){return x!==j;});
  c.job=null;c.state='idle';c.idleT=0.3;
  if(j.kind==='harvest'){
    var gain=YIELD[obj.type],w=tileToWorld(obj.gx,obj.gz);
    for(var k in gain){
      RES[k]+=gain[k];
      floatText(w.x,1.5,w.z,'+'+gain[k]+({wood:' 木材',stone:' 石材',food:' 食物'}[k]),
        {wood:'#e0aa6a',stone:'#c8d2d8',food:'#ff9a8a'}[k]);
    }
    burst(obj,obj.type==='tree'?'#7a9a52':(obj.type==='rock'?'#b8c0c6':'#c2504a'),18);
    if(obj.type==='tree')puff(w.x,1.6,w.z,'#5d7a44',10,{size:0.3,alpha:0.5,spread:1.1});
    else puff(w.x,0.5,w.z,obj.type==='rock'?'#9aa0a4':'#55763f',8,{size:0.3,alpha:0.42});
    obj.marked=false;
    removeObjectNow(obj,c);
    state.stats.harvested++;
    sfx('gain',{x:w.x,z:w.z});
    bus.emit('resource:gained',{obj:obj,gain:gain});
    updateResources();
    c.status='采集完成';
  }else if(j.kind==='clear'){
    var cw=tileToWorld(obj.gx,obj.gz);
    obj.clearing=false;
    burst(obj,'#9aa3a8',12);
    puff(cw.x,0.5,cw.z,'#8a927e',8,{size:0.3,alpha:0.4});
    removeObjectNow(obj,c);
    floatText(cw.x,1.3,cw.z,'已清除','#c9bda6');
    sfx('cancel',{x:cw.x,z:cw.z});
    c.status='清除完成';
  }else if(j.kind==='demolish'){
    var dw=tileToWorld(obj.gx,obj.gz),refund=REFUND[obj.type]||{};
    obj.demolish=false;
    burst(obj,'#c2a878',16);
    puff(dw.x,0.6,dw.z,'#b09a78',10,{size:0.34,alpha:0.45});
    var parts=[];
    for(var rk in refund){RES[rk]+=refund[rk];
      parts.push('+'+refund[rk]+({wood:' 木材',stone:' 石材'}[rk]));}
    removeObjectNow(obj,c);
    if(parts.length)floatText(dw.x,1.6,dw.z,parts.join(' '),'#e0aa6a');
    toast(NAMES[obj.type]+'已拆除'+(parts.length?'，返还 '+parts.join(' '):''));
    sfx('cancel',{x:dw.x,z:dw.z});
    updateResources();
    c.status='拆除完成';
  }else if(j.kind==='fuel'){
    clearJobMarker(obj);
    c.status='添柴完成';
  }else{
    finishBuild(obj);
    c.status='建造完成';
  }
}
export function startEat(c){
  var fire=null,i;
  for(i=0;i<fires.length;i++)if(fires[i].fuelHours>0){fire=fires[i];break;}
  if(!fire)fire=fires[0]||null;
  var go=function(){
    if(RES.food<2){c.state='idle';c.idleT=1;c.status='没有食物了';return;}
    RES.food-=2;updateResources();
    if(fire){var fw=tileToWorld(fire.gx,fire.gz);
      c.face=Math.atan2(fw.x-c.x,fw.z-c.z);}
    c.state='eat';c.eatT=2.2;
    c.status=(fire&&fire.fuelHours>0)?'在篝火边进食':'就着冷食吃';
  };
  if(fire){
    var p=pathToObject(c,fire);
    if(p){gotoPath(c,p,go,(fire.fuelHours>0)?'去篝火边吃饭':'去篝火边吃冷食');return;}
  }
  go();
}
export function startSleep(c){
  var bed=null,i;
  for(i=0;i<world.objects.length;i++){
    var o=world.objects[i];
    if(o.type==='bed'&&o.built&&!o.bedUser&&!o.demolish){bed=o;break;}
  }
  if(bed){
    bed.bedUser=c;c.sleepObj=bed;
    var p=findPath(c.gx,c.gz,bed.gx,bed.gz,bed);
    if(p){
      gotoPath(c,p,function(){
        c.state='sleep';c.status='在床上睡觉';sfx('sleep',{x:c.x,z:c.z});
        var w=tileToWorld(bed.gx,bed.gz);
        c.x=w.x;c.z=w.z+0.72;c.gx=bed.gx;c.gz=bed.gz;c.face=0;
      },'去床上睡觉',bed);
      return;
    }
    bed.bedUser=null;c.sleepObj=null;
  }
  var gx=CAMP.gx-1+Math.floor(rnd()*3),gz=CAMP.gz+2;
  gotoPath(c,findPath(c.gx,c.gz,gx,gz)||[],function(){
    c.state='sleep';c.status='在地上将就睡';sfx('sleep',{x:c.x,z:c.z});
  },'找地方睡觉');
}
export function wakeUp(c){
  sfx('wake',{x:c.x,z:c.z});
  if(c.sleepObj){c.sleepObj.bedUser=null;c.sleepObj=null;}
  c.state='idle';c.idleT=0.5;c.status='醒来了';
  c.mesh.rotation.x=0;c.mesh.position.y=0;
  if(c.nameSprite)c.nameSprite.position.set(0,1.78,0);
  var t=adjacentTiles({gx:c.gx,gz:c.gz})[0];
  if(t){var p=findPath(c.gx,c.gz,t.gx,t.gz);if(p)gotoPath(c,p,null,'起床活动');}
}
export function wander(c,status){
  var gx=CAMP.gx+Math.floor((rnd()-0.5)*9),gz=CAMP.gz+Math.floor((rnd()-0.5)*9);
  gx=Math.max(2,Math.min(W-3,gx));gz=Math.max(2,Math.min(H-3,gz));
  if(!passable(gx,gz)){c.idleT=0.8;return;}
  var p=findPath(c.gx,c.gz,gx,gz);
  if(p&&p.length){gotoPath(c,p,null,status||'在营地附近活动');c.wandering=true;}
  else c.idleT=0.8;
}
export function updateColonist(c,dt){
  var parts=c.mesh.userData.parts,moving=false;
  if(c.state==='move'){
    c.checkT-=dt;
    if(c.checkT<=0){
      c.checkT=0.5;
      var crit=(c.needs.food<10&&RES.food>=2)||c.needs.rest<8;
      if(c.wandering&&(crit||needsUrgent(c)||
          world.jobs.some(function(j){return!j.claimedBy;}))){
        c.path=[];c.state='idle';c.idleT=0;c.wandering=false;
      }else if(c.job&&crit){
        releaseJob(c);c.path=[];c.state='idle';c.idleT=0;
        c.status='先去休息一下';
      }
    }
    if(c.state==='move'&&c.path.length){
      var nt=c.path[0],nb=blocked[key(nt.gx,nt.gz)];
      if(nb&&nb!==c.allowObj&&!(nt.gx===c.gx&&nt.gz===c.gz)){
        var rp=c.destTile?findPathAny(c.gx,c.gz,[c.destTile],c.allowObj):null;
        if(rp&&rp.length)c.path=rp;
        else if(rp&&c.destTile&&c.gx===c.destTile.gx&&c.gz===c.destTile.gz)c.path=[];
        else{
          releaseJob(c);c.path=[];c.state='idle';c.idleT=0.6;
          c.status='路被堵住了';
        }
      }
    }
    if(c.state!=='move'){/* interrupted above */}
    else if(!c.path.length)arrive(c);
    else{
      var t=c.path[0],w=tileToWorld(t.gx,t.gz);
      var dx=w.x-c.x,dz=w.z-c.z,dist=Math.hypot(dx,dz);
      var speed=2.35*(c.needs.rest<15?0.7:1),step=speed*dt;
      if(dist<=Math.max(0.06,step)){
        c.x=w.x;c.z=w.z;c.gx=t.gx;c.gz=t.gz;c.path.shift();moving=true;
        if(dist>0.001)c.face=Math.atan2(dx,dz);
        if(!c.path.length)arrive(c);
      }
      else{c.x+=dx/dist*step;c.z+=dz/dist*step;
        c.face=Math.atan2(dx,dz);moving=true;}
    }
  }else if(c.state==='work'&&c.job){
    var j=c.job,obj=j.obj;
    if(j.kind==='fuel'){
      var ftw=tileToWorld(obj.gx,obj.gz);
      c.face=Math.atan2(ftw.x-c.x,ftw.z-c.z);
      if(needsUrgent(c)){
        /* urgent needs interrupt; the job stays queued for anyone */
        releaseJob(c);c.state='idle';c.idleT=0;
        c.mesh.rotation.x=0;parts.armR.rotation.x=0;parts.armL.rotation.x=0;
        c.status='先去处理自己的需求';
      }else{
        c.workT+=dt;
        var bend=Math.sin(Math.min(1,c.workT/c.workDur)*Math.PI);
        c.mesh.rotation.x=0.18+bend*0.22;
        parts.armR.rotation.x=-0.7-bend*0.9;
        parts.armL.rotation.x=-0.7-bend*0.9;
        c.status='添柴中 · 燃料 '+fuelDays(obj).toFixed(1)+'/'+obj.fuelTarget+' 天';
        if(c.workT>=c.workDur){c.workT=0;addOneFuelWood(c,j);}
      }
    }else{
    c.workT+=dt;
    var prog=Math.min(1,c.workT/c.workDur);
    var tw=tileToWorld(obj.gx,obj.gz);
    c.face=Math.atan2(tw.x-c.x,tw.z-c.z);
    if(obj.type==='berry'){
      c.mesh.rotation.x=0.42+Math.sin(c.workT*3.2)*0.12;
      parts.armR.rotation.x=-1.15+Math.sin(c.workT*3.2)*0.45;
      parts.armL.rotation.x=-1.0+Math.cos(c.workT*3.2)*0.45;
    }else if(obj.type==='rock'){
      var sw2=Math.sin(c.workT*6.4);
      c.mesh.rotation.x=0.14+Math.max(0,sw2)*0.16;
      parts.armR.rotation.x=-2.3+sw2*1.25;
      parts.armL.rotation.x=-2.3+sw2*1.25;
    }else{
      var sw3=Math.sin(c.workT*7);
      c.mesh.rotation.x=0.1+Math.max(0,sw3)*0.13;
      parts.armR.rotation.x=-1.9+sw3*1.1;
      parts.armL.rotation.x=-0.5+sw3*0.35;
    }
    if(j.kind==='harvest'||j.kind==='clear'){
      obj.group.rotation.z=Math.sin(c.workT*13)*0.035*(obj.type==='tree'?1:0.5);
    }
    if(j.kind!=='build'&&obj.ring){
      var rs=1-prog*0.38;obj.ring.scale.set(rs,rs,1);
    }
    if(j.kind==='demolish')
      obj.group.scale.y=Math.max(0.22,1-prog*0.78);
    c.status=(j.kind==='harvest'?(MARKVERB[obj.type]+'中 '):
      (j.kind==='build'?('建'+NAMES[obj.type]+' '):
      (j.kind==='demolish'?('拆'+NAMES[obj.type]+' '):
        ('清除'+RESNAME[obj.type]+' '))))+
      Math.round(prog*100)+'%';
    if(Math.floor(c.workT*2.2)!==Math.floor((c.workT-dt)*2.2)){
      var ww=tileToWorld(obj.gx,obj.gz);
      if(obj.type==='tree'){
        burst(obj,'#a9743f',4,1.1);
        puff(ww.x,1.7,ww.z,'#5d7a44',5,{size:0.26,alpha:0.5,spread:0.9});
      }else if(obj.type==='rock'){
        burst(obj,'#c8d2d8',4,1.1);
        puff(ww.x,0.45,ww.z,'#9aa0a4',6,{size:0.3,alpha:0.4});
      }else if(obj.type==='berry'){
        puff(ww.x,0.55,ww.z,'#55763f',4,{size:0.22,alpha:0.45});
        burst(obj,'#c2504a',2,0.8);
      }else{
        puff(ww.x,0.5,ww.z,'#c2a878',6,{size:0.3,alpha:0.38});
        burst(obj,'#d9b878',3,0.9);
      }
      sfx((j.kind==='build'||j.kind==='demolish')?'build':
        (obj.type==='rock'?'stone':
        (obj.type==='berry'?'berry':'chop')),{x:ww.x,z:ww.z});
      if(j.kind==='harvest'||j.kind==='clear'){
        var bs=obj.baseScale||1;
        var s=bs*Math.max(0.55,1-prog*0.45);
        obj.group.scale.set(s,s,s);
      }else obj.progress=prog;
    }
    if(c.workT>=c.workDur){
      parts.armR.rotation.x=0;parts.armL.rotation.x=0;
      c.mesh.rotation.x=0;obj.group.rotation.z=0;
      finishWork(c,j);
    }
    }
  }else if(c.state==='eat'){
    c.eatT-=dt;
    parts.armR.rotation.x=-1.6+Math.sin(c.eatT*5)*0.5;
    if(c.eatT<=0){
      parts.armR.rotation.x=0;
      c.needs.food=Math.min(100,c.needs.food+52);
      c.needs.mood=Math.min(100,c.needs.mood+6);sfx('eat',{x:c.x,z:c.z});
      c.state='idle';c.idleT=0.4;c.status='吃饱了';
    }
  }else if(c.state==='sleep'){
    c.needs.rest=Math.min(100,c.needs.rest+dt*(c.sleepObj?0.85:0.6));
    c.mesh.rotation.x=-Math.PI/2.15;
    c.mesh.position.y=c.sleepObj?0.52:0.24;
    if(c.nameSprite)c.nameSprite.position.set(0,0.18,1.05);
    var bucket=Math.floor(performance.now()/1500);
    if(bucket!==c._zzz){c._zzz=bucket;floatText(c.x,1.15,c.z-0.6,'Z z','#9fc6d8');}
    var morning=state.hour>6.2&&state.hour<10;
    if(c.needs.rest>=97||(morning&&c.needs.rest>55))wakeUp(c);
  }else{
    c.idleT-=dt;
    if(c.idleT<=0&&!takeJob(c)){
      wander(c,world.jobs.length?c.status:null);
      c.idleT=1.2+rnd()*1.5;
    }
  }
  if(c.state!=='sleep')c.needs.rest=Math.max(0,c.needs.rest-dt*0.34);
  c.needs.food=Math.max(0,c.needs.food-dt*0.42);
  var moodTarget=(c.needs.food+c.needs.rest)/2+(fires.some(function(f){return f.fuelHours>0;})?6:0);
  if(state.hour>21||state.hour<5)moodTarget-=8;
  c.needs.mood+=(Math.max(5,Math.min(96,moodTarget))-c.needs.mood)*dt*0.05;
  if(c.needs.food<18&&c.state!=='eat'&&RES.food<2&&!c._hungryWarned){
    c._hungryWarned=true;toast(c.name+' 饿了，营地里没有食物');
  }
  if(c.needs.food>40)c._hungryWarned=false;
  if(moving){
    c.walkPhase+=dt*9;
    var sw=Math.sin(c.walkPhase)*0.62;
    parts.legL.rotation.x=sw;parts.legR.rotation.x=-sw;
    parts.armL.rotation.x=-sw*0.8;parts.armR.rotation.x=sw*0.8;
    c.mesh.position.y=Math.abs(Math.sin(c.walkPhase))*0.05;
  }else if(c.state!=='sleep'){
    parts.legL.rotation.x*=0.8;parts.legR.rotation.x*=0.8;
    if(c.state==='idle'){
      parts.armL.rotation.x=Math.sin(performance.now()*0.0016+c.walkPhase)*0.08;
      parts.armR.rotation.x=-parts.armL.rotation.x;
    }
    c.mesh.position.y=0;
  }
  if(c.state!=='sleep'&&c.state!=='work')c.mesh.rotation.x=0;
  if(c.state==='move'||c.state==='idle'){
    colonists.forEach(function(o){
      if(o===c||o.state==='sleep')return;
      var dx=c.x-o.x,dz=c.z-o.z,d2=dx*dx+dz*dz;
      if(d2>0.0001&&d2<0.2){
        var d=Math.sqrt(d2),push=(0.45-d)*dt*1.6;
        c.x+=dx/d*push;c.z+=dz/d*push;
      }
    });
  }
  c.mesh.position.x=c.x;c.mesh.position.z=c.z;
  var cur=c.mesh.rotation.y;
  var diff=((c.face-cur+Math.PI*3)%(Math.PI*2))-Math.PI;
  c.mesh.rotation.y=cur+diff*Math.min(1,dt*10);
}

/* day cycle: every channel (sky dome, fog, hemi, sun/moon, exposure)
   interpolated on smoothstep curves between stops — no steps, no banding */
