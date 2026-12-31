import { sfx } from '../audio/AudioManager.js';
import { bus } from '../core/EventBus.js';
import { _c1, _c2 } from '../core/TimeSystem.js';
import { RES, WIND, env, fires, motionScale, world } from '../core/World.js';
import { cam } from '../rendering/CameraController.js';
import { blobTex, burst, emberSys, fireflySys, flicker, floatText, glowTex, leafSys, pollenSys, puff, rippleTex, skyClouds, smokeSys, starsMesh, updateParticles } from '../rendering/Effects.js';
import { scene } from '../rendering/SceneManager.js';
import { addJobMarker, clearJobMarker } from './JobSystem.js';
import { toast, updateResources } from '../ui/HUD.js';
import { tileToWorld } from '../world/Grid.js';
import { colonistBlobs, terrain } from '../world/Terrain.js';

export function fireFactor(o){
  if(!o.built||o.fuelHours<=0)return 0;
  return Math.pow(Math.min(1,o.fuelHours/24),0.7);
}
export function formatFuel(hours){
  var total=Math.ceil(hours);
  if(total>=24){
    var d=Math.floor(total/24),r=total%24;
    return d+' 天'+(r?' '+r+' 小时':'');
  }
  if(total>=1)return total+' 小时';
  return Math.max(1,Math.round(hours*60))+' 分钟';
}
/* ---- campfire maintain threshold (RimWorld-style) ----
   The player cannot add wood directly. Each campfire has a maintain
   threshold of 0-20 days (fuel itself is also capped at 20 days).
   When remaining fuel drops to <=1 day (or the fire is out) and the
   threshold is above current fuel, a colonist takes a 添柴 job and
   adds wood one piece at a time (+1 day each) until the threshold
   is reached or the wood stock runs out. Threshold 0 = never
   maintain; lowering the threshold never removes fuel. */
export var FUEL_CAP_DAYS=20,FUEL_DAY_H=24;
export function fuelDays(o){return o.fuelHours/FUEL_DAY_H;}
export function clampFuelTarget(v){
  v=Math.round(+v||0);
  return Math.max(0,Math.min(FUEL_CAP_DAYS,v));
}
export function fuelJobFor(o){
  for(var i=0;i<world.jobs.length;i++)
    if(world.jobs[i].kind==='fuel'&&world.jobs[i].obj===o)return world.jobs[i];
  return null;
}
export function fuelNeeded(o){
  return o.built&&!o.demolish&&o.fuelTarget>0&&
    o.fuelHours<=FUEL_DAY_H&&fuelDays(o)<o.fuelTarget-0.01;
}
export function cancelFuelJob(o){
  var j=fuelJobFor(o);if(!j)return false;
  world.jobs=world.jobs.filter(function(x){return x!==j;});
  if(j.claimedBy){
    var c=j.claimedBy;c.job=null;
    if(c.state==='work'||c.state==='move'){
      c.path=[];c.state='idle';c.idleT=0.3;c.status='添柴已取消';
      c.mesh.rotation.x=0;
    }
  }
  if(!o.demolish)clearJobMarker(o);
  return true;
}
export function checkFuelJobs(){
  fires.forEach(function(o){
    if(!o.built)return;
    o.fuelTarget=clampFuelTarget(o.fuelTarget==null?3:o.fuelTarget);
    if(o.fuelHours>FUEL_CAP_DAYS*FUEL_DAY_H)
      o.fuelHours=FUEL_CAP_DAYS*FUEL_DAY_H;
    if(o.fuelHours>FUEL_DAY_H)o.warnedLow=false;
    if(RES.wood>=1)o.fuelNoWoodWarned=false;
    var j=fuelJobFor(o);
    /* no longer wanted: threshold lowered to/below current fuel,
       set to 0, or the campfire is being demolished */
    if(j&&(o.demolish||o.fuelTarget<=0||fuelDays(o)>=o.fuelTarget-0.01)){
      cancelFuelJob(o);j=null;
    }
    if(fuelNeeded(o)&&RES.wood<1&&(!j||!j.claimedBy)&&
       !o.fuelNoWoodWarned){
      o.fuelNoWoodWarned=true;
      var w0=tileToWorld(o.gx,o.gz);
      floatText(w0.x,1.5,w0.z,'缺木材，无法添柴','#ffb84d');
      toast('篝火燃料不足且营地没有木材，采集到木材后殖民者会自动添柴');
      sfx('warn',{x:w0.x,z:w0.z});
    }
    if(!j&&fuelNeeded(o)&&RES.wood>=1){
      world.jobs.push({kind:'fuel',obj:o,claimedBy:null});
      if(!o.ring)addJobMarker(o,0xffb84d);
    }
  });
}
export function setFuelTarget(o,v){
  o.fuelTarget=clampFuelTarget(v);
  checkFuelJobs();
  return o.fuelTarget;
}
export function finishFuelJob(c,j,msg){
  world.jobs=world.jobs.filter(function(x){return x!==j;});
  if(c.job===j)c.job=null;
  c.state='idle';c.idleT=0.3;c.mesh.rotation.x=0;
  if(msg)c.status=msg;
  if(!j.obj.demolish)clearJobMarker(j.obj);
}
export function addOneFuelWood(c,j){
  var o=j.obj,w=tileToWorld(o.gx,o.gz);
  if(o.fuelTarget<=0||fuelDays(o)>=o.fuelTarget-0.01){
    finishFuelJob(c,j,'添柴完成');return;
  }
  if(RES.wood<1){
    if(!o.fuelNoWoodWarned){
      o.fuelNoWoodWarned=true;
      floatText(w.x,1.5,w.z,'缺木材，无法添柴','#ffb84d');
      toast('篝火添柴缺木材，采集到木材后殖民者会自动继续添柴');
      sfx('warn',{x:w.x,z:w.z});
    }
    finishFuelJob(c,j,'缺木材，添柴暂停');
    return;
  }
  var wasOut=o.fuelHours<=0;
  RES.wood-=1;
  o.fuelHours=Math.min(FUEL_CAP_DAYS*FUEL_DAY_H,o.fuelHours+FUEL_DAY_H);
  o.warnedLow=false;
  updateResources();
  burst(o,'#ffb84d',10,0.9);
  floatText(w.x,1.45,w.z,'添柴 +1 天','#ffb84d');
  sfx(wasOut?'relight':'fuel',{x:w.x,z:w.z});
  /* small tolerance: fuel kept burning while walking/adding, so a
     whole-day refill lands exactly on the threshold wood count */
  if(fuelDays(o)>=o.fuelTarget-0.09||
     o.fuelHours>=FUEL_CAP_DAYS*FUEL_DAY_H){
    toast('篝火已添柴到 '+formatFuel(o.fuelHours)+
      '（维持阈值 '+o.fuelTarget+' 天）');
    finishFuelJob(c,j,'添柴完成');
  }else c.status='添柴中 · 燃料 '+fuelDays(o).toFixed(1)+'/'+
    o.fuelTarget+' 天';
}
export function fuelText(o){
  return o.fuelHours>0
    ?('燃料剩余：'+formatFuel(o.fuelHours)+'（上限 20 天）')
    :'篝火已熄灭';
}
export function fuelStatusText(o){
  var d=fuelDays(o),t=o.fuelTarget;
  if(t<=0)return o.fuelHours>0
    ?'维持阈值 <b>0 天</b>：不添柴，烧完就熄灭'
    :'已熄灭 · 维持阈值 <b>0 天</b>，不会重燃（调高阈值后殖民者会来添柴）';
  if(d>=t-0.01)
    return '燃料已达阈值 <b>'+t+' 天</b>，降到还剩 1 天时殖民者自动补满';
  if(o.fuelHours>FUEL_DAY_H)
    return '还剩 '+formatFuel(o.fuelHours)+
      '，降到 1 天时殖民者自动添柴补到 <b>'+t+' 天</b>';
  var j=fuelJobFor(o);
  if(j&&j.claimedBy)
    return '<b>'+j.claimedBy.name+'</b> 正在添柴，补到 <b>'+t+
      ' 天</b>（每根木头 +1 天）';
  if(RES.wood<1)
    return '缺木材：采集到木材后殖民者自动添柴补到 <b>'+t+' 天</b>';
  if(j)return '已派工添柴，等待殖民者来补到 <b>'+t+' 天</b>';
  return '殖民者即将来添柴，补到 <b>'+t+' 天</b>';
}
export function updateFuel(gameHours){
  fires.forEach(function(o){
    if(!o.built||o.fuelHours<=0)return;
    o.fuelHours-=gameHours;
    var w=tileToWorld(o.gx,o.gz);
    if(o.fuelHours<=0){
      o.fuelHours=0;
      burst(o,'#8a8578',10,0.9);
      floatText(w.x,1.5,w.z,'篝火熄灭了','#c9bda6');
      toast(o.fuelTarget>0
        ?(RES.wood>=1?'篝火熄灭了，殖民者会来添柴重新点燃'
          :'篝火熄灭了，营地没有木材，采集后殖民者会来添柴')
        :'篝火熄灭了（维持阈值为 0，不添柴）');
      sfx('out',{x:w.x,z:w.z});
    }else if(o.fuelHours<=6&&!o.warnedLow&&o.fuelTarget<=0){
      o.warnedLow=true;
      bus.emit('campfire:lowFuel',{obj:o});
      sfx('warn',{x:w.x,z:w.z});
      floatText(w.x,1.5,w.z,'燃料快烧完了','#ffb84d');
      toast('篝火燃料快烧完了（维持阈值为 0，调高阈值殖民者才会添柴）');
    }
  });
  checkFuelJobs();
}
export function updateFireVisual(o,now,night,sparkDt){
  var f=fireFactor(o),ud=o.group.userData;
  var t=now*0.001,seed=o.gx*3.1+o.gz*1.7;
  var fl=flicker(t,seed); /* smoothed multi-sine noise, never jumps */
  if(ud.flame){
    ud.flame.visible=f>0;
    if(f>0){
      var breathe=1+Math.sin(t*6.3+seed)*0.07;
      var fs=(0.2+0.8*f)*fl*breathe;
      ud.flame.scale.set(fs*(2-fl),fs,fs*(2-fl));
      ud.flame.rotation.y+=0.012;
      /* flame leans with the same wind that bends the trees */
      ud.flame.rotation.z=-WIND.x*0.14*WIND.gust+
        Math.sin(t*7.1+seed)*0.045;
      ud.flame.rotation.x=WIND.z*0.11*WIND.gust+
        Math.cos(t*6.2+seed)*0.04;
    }
  }
  if(ud.flameMats)ud.flameMats.forEach(function(fm){
    fm.m.emissiveIntensity=fm.base*(0.25+0.75*f)*fl;
  });
  if(ud.glow){
    /* gradient pool: strongest at night, always fading to zero alpha */
    ud.glow.material.opacity=ud.glow.userData.baseOpacity*f*fl*
      (0.32+0.68*env.nightF);
    var gs=(0.45+0.55*f)*(0.96+0.07*fl);
    ud.glow.scale.set(gs,gs,1);
  }
  if(ud.halo){
    ud.halo.visible=f>0;
    ud.halo.material.opacity=ud.halo.userData.baseOpacity*f*fl*
      (0.3+0.7*env.nightF);
    var hs=ud.halo.userData.baseScale*(0.35+0.65*f)*(0.94+0.1*fl);
    ud.halo.scale.set(hs,hs,1);
  }
  if(sparkDt>0&&f>0&&Math.random()<sparkDt*2.4*f){
    var w=tileToWorld(o.gx,o.gz);
    emberSys.spawn({x:w.x+(Math.random()-0.5)*0.24,
      y:0.55,z:w.z+(Math.random()-0.5)*0.24,
      vx:(Math.random()-0.5)*0.22,vy:0.75+Math.random()*0.65,
      vz:(Math.random()-0.5)*0.22,
      life:1.1+Math.random()*1.1,size0:0.055,size1:0.02,alpha:0.95,
      grav:-0.22,drag:0.7,windK:0.5,swayAmp:0.16,swayFreq:5,
      color:'#ffc24d',color1:'#d95f16'});
  }
  return f;
}
export function updateLighting(now,sparkDt){
  var night=env.nightF>0.5;
  fires.forEach(function(o){
    var f=updateFireVisual(o,now,night,sparkDt);
    var light=o.group.userData.light;
    if(light){
      /* gentle decay + wide distance: pool melts into ambient */
      light.intensity=(9+23*env.nightF)*f*flicker(now*0.001,o.gx*3.1+o.gz*1.7);
      light.distance=6+8*f;
    }
  });
}

/* ---- ambient dynamics: one wind, real-time (runs while paused) ---- */
export var _dummy=new THREE.Object3D();
export var ripples=[],waterGlint=null;
(function(){
  for(var i=0;i<4;i++){
    var m=new THREE.Mesh(new THREE.PlaneGeometry(2,2),
      new THREE.MeshBasicMaterial({map:rippleTex,transparent:true,opacity:0,
        depthWrite:false,color:0xd8ecf2}));
    m.rotation.x=-Math.PI/2;m.renderOrder=3;
    var a=i*1.9+0.6;
    m.position.set(terrain.pondCenter.x+Math.cos(a)*0.75,0.045,
      terrain.pondCenter.z+Math.sin(a)*0.75);
    scene.add(m);
    ripples.push({mesh:m,off:i*0.27});
  }
  waterGlint=new THREE.Mesh(new THREE.PlaneGeometry(3.1,3.1),
    new THREE.MeshBasicMaterial({map:glowTex,transparent:true,opacity:0.12,
      blending:THREE.AdditiveBlending,depthWrite:false,color:0xffe0b0}));
  waterGlint.rotation.x=-Math.PI/2;waterGlint.renderOrder=3;
  waterGlint.position.set(terrain.pondCenter.x,0.05,terrain.pondCenter.z);
  scene.add(waterGlint);
})();
export var cloudShadowMat=new THREE.MeshBasicMaterial({map:blobTex,transparent:true,
  opacity:0,depthWrite:false});
export var cloudShadows=[];
for(var csi=0;csi<5;csi++){
  var cs=new THREE.Mesh(new THREE.PlaneGeometry(2,2),cloudShadowMat);
  cs.rotation.set(-Math.PI/2,0,Math.atan2(WIND.z,WIND.x)+0.4);
  cs.position.set((Math.random()-0.5)*48,0.014,(Math.random()-0.5)*48);
  cs.scale.set(6.5+Math.random()*4.5,4+Math.random()*2.6,1);
  cs.renderOrder=1;scene.add(cs);cloudShadows.push(cs);
}
export var SMOKE_DAY=new THREE.Color(0x7e858a),SMOKE_NIGHT=new THREE.Color(0x574a3e),
    SMOKE_DUSK=new THREE.Color(0x8a6a52),_smokeCol=new THREE.Color();
export function spawnSmoke(o,f){
  var w=tileToWorld(o.gx,o.gz);
  _smokeCol.copy(SMOKE_DAY).lerp(SMOKE_NIGHT,env.nightF).lerp(SMOKE_DUSK,env.duskF*0.35);
  smokeSys.spawn({x:w.x+(Math.random()-0.5)*0.22,
    y:0.85,z:w.z+(Math.random()-0.5)*0.22,
    vx:(Math.random()-0.5)*0.09,vy:0.78+Math.random()*0.28,
    vz:(Math.random()-0.5)*0.09,
    life:3.2+Math.random()*2.1,
    size0:0.42,size1:2.35,
    alpha:0.26*(0.35+0.65*f),
    grav:-0.045,drag:0.14,windK:0.52,swayAmp:0.13,swayFreq:1.35,
    spin:(Math.random()-0.5)*0.7,color:_smokeCol});
}
export var leafAcc=0;
export function cullFar(sys,maxD){
  sys.parts.forEach(function(p){
    if(Math.hypot(p.x-cam.target.x,p.z-cam.target.z)>maxD&&p.life>p.t+0.4)
      p.life=p.t+0.4;
  });
}
export function updateAmbient(rawDt,now){
  WIND.t+=rawDt;
  WIND.gust=Math.max(0.3,0.68+0.34*(0.62*Math.sin(WIND.t*0.21)+
    0.38*Math.sin(WIND.t*0.57+1.7)));
  var t=WIND.t,amp=(0.015+0.021*WIND.gust)*motionScale;
  /* tree canopies + berry bushes sway on per-object phase */
  world.objects.forEach(function(o){
    if(o.type==='tree'&&o.built&&o.group.userData.canopy){
      var ph=o.group.userData.phase,cp=o.group.userData.canopy;
      cp.rotation.z=-WIND.x*0.02*WIND.gust*motionScale+
        Math.sin(t*0.9+ph)*amp+Math.sin(t*1.9+ph*2)*amp*0.4;
      cp.rotation.x=WIND.z*0.016*WIND.gust*motionScale+
        Math.cos(t*0.77+ph)*amp*0.8;
    }else if(o.type==='berry'&&o.built&&!o.marked){
      o.group.rotation.z=Math.sin(t*1.6+o.gx*1.3+o.gz)*0.014*WIND.gust*motionScale;
    }
  });
  /* pond: expanding ripple rings + travelling specular glint */
  ripples.forEach(function(r){
    var cyc=(t*0.085+r.off)%1,sc=0.35+cyc*1.8;
    r.mesh.scale.set(sc,sc,1);
    r.mesh.material.opacity=(1-cyc)*0.2*(0.3+0.7*env.dayF)+env.nightF*0.04;
  });
  if(waterGlint){
    waterGlint.position.x=terrain.pondCenter.x+Math.sin(t*0.23)*0.85;
    waterGlint.position.z=terrain.pondCenter.z+Math.cos(t*0.19)*0.7;
    waterGlint.material.opacity=(0.09+0.08*Math.sin(t*2.3))*
      (0.25+0.75*Math.max(env.dayF,env.duskF))+env.nightF*0.045;
    waterGlint.material.color.copy(_c1.setHex(0xcfe0ea))
      .lerp(_c2.setHex(0xffb066),env.duskF);
  }
  if(terrain.waterMat)terrain.waterMat.roughness=0.13+0.07*(0.5+0.5*Math.sin(t*1.4));
  /* smoke from every lit fire, drifting downwind */
  fires.forEach(function(o){
    var f=fireFactor(o);
    if(f<=0||!o.built)return;
    o._smoke=(o._smoke||0)+rawDt*6.5*f*
      (0.55+0.45*motionScale);
    while(o._smoke>=1){o._smoke-=1;spawnSmoke(o,f);}
  });
  /* daytime dust / pollen motes */
  pollenSys.uniforms.uAlpha.value=env.dayF;
  var pTarget=Math.round(46*env.dayF*motionScale),spawned=0;
  while(pollenSys.parts.length<pTarget&&spawned<3){
    spawned++;
    var plife=7+Math.random()*6;
    pollenSys.spawn({x:cam.target.x+(Math.random()-0.5)*26,
      y:0.3+Math.random()*2.7,z:cam.target.z+(Math.random()-0.5)*26,
      vx:0,vy:(Math.random()-0.5)*0.07,vz:0,
      life:plife,t:Math.random()*plife*0.65,
      size0:0.045,size1:0.065,alpha:0.36,windK:0.55,
      swayAmp:0.26,swayFreq:0.9,color:'#e8dcb0'});
  }
  cullFar(pollenSys,20);
  /* fireflies after dark, around camp and pond */
  fireflySys.uniforms.uAlpha.value=env.nightF;
  var fTarget=Math.round(42*env.nightF*motionScale);spawned=0;
  while(fireflySys.parts.length<fTarget&&spawned<3){
    spawned++;
    var fc=Math.random()<0.45?terrain.pondCenter:{x:0.5,z:0.5};
    var fa=Math.random()*6.28,fr=2+Math.random()*8;
    var flife=9+Math.random()*7;
    fireflySys.spawn({x:fc.x+Math.cos(fa)*fr,y:0.35+Math.random()*1.35,
      z:fc.z+Math.sin(fa)*fr,
      vx:(Math.random()-0.5)*0.14,vy:(Math.random()-0.5)*0.05,
      vz:(Math.random()-0.5)*0.14,
      life:flife,t:Math.random()*flife*0.65,
      size0:0.135,size1:0.11,alpha:0.95,windK:0.14,
      swayAmp:0.5,swayFreq:1.25,blink:1.9+Math.random()*1.3,
      color:'#cfe88a',color1:'#9ac24d'});
  }
  cullFar(fireflySys,22);
  /* occasional falling leaves from real canopies */
  leafAcc+=rawDt*0.85*motionScale*(0.45+WIND.gust);
  while(leafAcc>=1){
    leafAcc-=1;
    var trees=world.objects.filter(function(o){return o.type==='tree'&&o.built;});
    if(!trees.length)break;
    var tr2=trees[Math.floor(Math.random()*trees.length)];
    var tw=tileToWorld(tr2.gx,tr2.gz);
    var leafCols=['#6d8148','#7a8a4a','#a8843f','#8a6a35'];
    leafSys.spawn({x:tw.x+(Math.random()-0.5)*1.3,
      y:2.5+Math.random()*1.5,z:tw.z+(Math.random()-0.5)*1.3,
      vx:0,vy:-0.48-Math.random()*0.25,vz:0,
      life:4.6,size0:0.17,size1:0.15,alpha:0.88,
      windK:0.8,swayAmp:0.55,swayFreq:2.6,
      spin:(Math.random()-0.5)*5,floorY:0.06,
      color:leafCols[Math.floor(Math.random()*leafCols.length)]});
  }
  /* soft cloud shadows drifting across the ground */
  cloudShadowMat.opacity=0.19*env.dayF*(1-env.duskF*0.35)+0.05*env.duskF;
  cloudShadows.forEach(function(cs){
    cs.position.x+=WIND.x*(0.5+0.55*WIND.gust)*rawDt;
    cs.position.z+=WIND.z*(0.5+0.55*WIND.gust)*rawDt;
    if(cs.position.x>32)cs.position.x=-32;
    if(cs.position.z>32)cs.position.z=-32;
    if(cs.position.z<-32)cs.position.z=32;
  });
  skyClouds.forEach(function(sc){
    sc.position.x+=WIND.x*rawDt*0.65;
    sc.position.z+=WIND.z*rawDt*0.65;
    if(sc.position.x>145)sc.position.x=-145;
    if(sc.position.z>145)sc.position.z=-145;
  });
  if(starsMesh)starsMesh.rotation.y+=rawDt*0.0022;
  /* colonist contact shadows follow; footstep dust while walking */
  colonistBlobs.forEach(function(cb){
    cb.blob.position.x=cb.c.x;cb.blob.position.z=cb.c.z;
    if(cb.c.state==='sleep')cb.blob.scale.set(0.44,0.44*1.75,1);
    else cb.blob.scale.set(0.44,0.44,1);
    if(cb.c.state==='move'&&Math.random()<rawDt*1.3)
      puff(cb.c.x,0.12,cb.c.z,'#a89878',1,{size:0.15,alpha:0.15,spread:0.2});
  });
  updateParticles(rawDt);
}

/* HUD */
