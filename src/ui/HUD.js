import { audio, sfx } from '../audio/AudioManager.js';
import { COSTS, MARKVERB } from '../content/definitions.js';
import { RES, colonists, state, world } from '../core/World.js';
import { applyCam, cam } from '../rendering/CameraController.js';
import { fuelDays, fuelJobFor, fuelStatusText, fuelText } from '../systems/EnvironmentSystem.js';
import { canAfford } from '../systems/ResourceSystem.js';
import { renderTray, setTool } from './BuildMenu.js';
import { select } from './SelectionPanel.js';

export function $(id){return document.getElementById(id);}
export var prevRES={wood:RES.wood,stone:RES.stone,food:RES.food};
export function updateResources(){
  [['wood','rWood'],['stone','rStone'],['food','rFood']].forEach(function(pair){
    var el=$(pair[1]);
    el.textContent=RES[pair[0]];
    if(RES[pair[0]]>prevRES[pair[0]]){
      var wrap=el.parentNode;
      wrap.classList.remove('pop');void wrap.offsetWidth;wrap.classList.add('pop');
    }
    prevRES[pair[0]]=RES[pair[0]];
  });
  renderTray();
}
export var toastTimer=null;
export function toast(msg){
  var el=$('toast');el.textContent=msg;el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer=setTimeout(function(){el.classList.remove('show');},2600);
}
export var objectives=[
 {text:'标记 3 处资源',done:function(){return state.stats.marked>=3;}},
 {text:'采集 3 处资源',done:function(){return state.stats.harvested>=3;}},
 {text:'建成一张床',done:function(){return world.objects.some(function(o){return o.type==='bed'&&o.built;});}},
 {text:'建成一面原木墙',done:function(){return world.objects.some(function(o){return o.type==='wall'&&o.built;});}},
 {text:'活到第 2 天',done:function(){return state.day>=2;}}
];
export var objSig='';
export function updateObjective(){
  var states=objectives.map(function(o){return o.done();});
  var sig=states.join(',');
  if(sig===objSig)return;
  objSig=sig;
  $('objList').innerHTML=objectives.map(function(o,i){
    return'<div class="'+(states[i]?'done':'')+'"><span class="box">'+
      (states[i]?'✓':'○')+'</span>'+o.text+'</div>';
  }).join('');
  var next=null;
  objectives.forEach(function(o,i){if(!next&&!states[i])next=o;});
  $('nextGoal').textContent=next?('目标：'+next.text+' ▾'):'目标完成，营地运转起来了';
}
/* compact HUD: objective list stays folded; the current-goal chip
   toggles the full checklist */
$('nextGoal').addEventListener('click',function(){
  audio();sfx('tap');
  $('objective').classList.toggle('open');
});
export var chipEls=[];
/* colonists spawn in startGame() after module init, so chips must be
   built then, not at import time (that left the chip column empty) */
export function initChips(){
 if(chipEls.length)return;
 colonists.forEach(function(c){
  var b=document.createElement('button');
  b.className='chip plate';
  b.innerHTML='<span class="face" style="background:#'+c.coat.toString(16).padStart(6,'0')+'"></span>'+
    '<span><span class="nm">'+c.name+'</span><br><span class="st"></span></span>';
  b.addEventListener('click',function(){
    audio();setTool('select');select({kind:'colonist',c:c});sfx('select');
    state.follow=null;
    cam.target.set(c.x,0,c.z);applyCam();
  });
  $('chips').appendChild(b);
  chipEls.push({el:b,st:b.querySelector('.st'),c:c});
 });
}
export function updateChips(){
  chipEls.forEach(function(ch){
    if(ch.st.textContent!==ch.c.status)ch.st.textContent=ch.c.status;
    ch.el.classList.toggle('sel',!!(state.selected&&state.selected.c===ch.c));
  });
}
export function needBar(label,v,color,k){
  return'<div class="need"><label>'+label+'</label><div class="bar">'+
    '<div class="fill" data-fill="'+k+'" style="width:'+Math.round(v)+'%;background:'+color+'"></div></div>'+
    '<b data-val="'+k+'">'+Math.round(v)+'</b></div>';
}
export function updateInfoDynamic(){
  var sel=state.selected;
  if(!sel)return;
  if(sel.kind==='colonist'){
    var c=sel.c,st=$('infoStatus');
    if(st)st.textContent=c.status;
    ['food','rest','mood'].forEach(function(k){
      var f=document.querySelector('[data-fill="'+k+'"]');
      var v=document.querySelector('[data-val="'+k+'"]');
      if(f)f.style.width=Math.round(c.needs[k])+'%';
      if(v)v.textContent=Math.round(c.needs[k]);
    });
    var fc=$('infoCenter');
    if(fc)fc.textContent=(state.follow===c)?'跟随中 · 点击取消':'镜头跟随';
  }else if(sel.kind==='terrain'){
    return;
  }else{
    var o=sel.obj,pg=$('infoProg');
    if(!pg)return;
    var worker=null;
    colonists.forEach(function(c){if(c.job&&c.job.obj===o)worker=c;});
    if(!o.built)
      pg.textContent=worker?(worker.state==='work'
          ?(worker.name+' 施工中 · '+Math.round((o.progress||0)*100)+'%')
          :(worker.name+' 正在赶来施工'))
        :((o.paid||canAfford(COSTS[o.type]))?'等待殖民者来施工':'材料不足，殖民者在等材料');
    else if(o.marked||o.clearing||o.demolish){
      var verb=o.demolish?'拆除':(o.clearing?'清除':MARKVERB[o.type]);
      pg.textContent=worker?(worker.state==='work'
          ?(worker.name+' '+verb+'中 · '+
            Math.round(Math.min(1,worker.workT/worker.workDur)*100)+'%')
          :(worker.name+' 正在赶来'+verb))
        :('已下达'+verb+'，等待殖民者');
    }
    else if(o.type==='campfire'&&o.built&&fuelJobFor(o)){
      var fj=fuelJobFor(o);
      pg.textContent=fj.claimedBy
        ?(fj.claimedBy.name+' 添柴中 · 燃料 '+fuelDays(o).toFixed(1)+
          '/'+o.fuelTarget+' 天')
        :'已派工添柴，等待殖民者';
    }
    else pg.textContent='';
    var fe=$('infoFuel');
    if(fe&&o.type==='campfire'&&o.built)fe.textContent=fuelText(o);
    if(o.type==='campfire'&&o.built){
      var fs=$('fuelStatus');if(fs)fs.innerHTML=fuelStatusText(o);
      var fv=$('fuelTargetVal');
      if(fv)fv.textContent=o.fuelTarget+' 天';
      var rg=$('fuelRange');
      if(rg&&document.activeElement!==rg&&+rg.value!==o.fuelTarget)
        rg.value=o.fuelTarget;
      var fminus=$('fuelMinus'),fplus=$('fuelPlus');
      if(fminus)fminus.disabled=o.fuelTarget<=0;
      if(fplus)fplus.disabled=o.fuelTarget>=20;
    }
  }
}
