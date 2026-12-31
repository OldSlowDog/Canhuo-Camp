import { sfx } from '../audio/AudioManager.js';
import { COSTS, MARKVERB, NAMES, REFUND, YIELD } from '../content/definitions.js';
import { state } from '../core/World.js';
import { applyCam, cam } from '../rendering/CameraController.js';
import { selRing } from '../rendering/EntityRenderer.js';
import { cancelBlueprint } from '../systems/ConstructionSystem.js';
import { fuelStatusText, fuelText, setFuelTarget } from '../systems/EnvironmentSystem.js';
import { cancelClear, cancelDemolish, queueClear, queueDemolish, queueHarvest, unmark } from '../systems/JobSystem.js';
import { costText } from '../systems/ResourceSystem.js';
import { $, needBar, toast, updateChips, updateInfoDynamic } from './HUD.js';
import { tileToWorld } from '../world/Grid.js';

var infoKey='';

export function select(ref){state.selected=ref;selRing.visible=true;refreshInfo();updateChips();}
export function clearSelection(){
  state.selected=null;selRing.visible=false;infoKey='';
  $('info').classList.remove('show');updateChips();
}
export function refreshInfo(){
  var sel=state.selected;
  if(!sel){$('info').classList.remove('show');infoKey='';return;}
  var k=sel.kind==='colonist'?('c:'+sel.c.name)
    :(sel.kind==='terrain'?('t:'+sel.gx+','+sel.gz)
    :('o:'+sel.obj.type+':'+sel.obj.gx+','+sel.obj.gz+':'+sel.obj.marked+':'+
      sel.obj.clearing+':'+sel.obj.demolish+':'+sel.obj.built));
  if(k===infoKey&&$('info').classList.contains('show')){updateInfoDynamic();return;}
  infoKey=k;
  var html='';
  if(sel.kind==='colonist'){
    var c=sel.c;
    html='<h2>'+c.name+'<small>'+c.role+'</small></h2>'+
      '<div class="desc">'+c.trait+'<br>正在：<span id="infoStatus">'+c.status+'</span></div>'+
      needBar('食物',c.needs.food,'#c2504a','food')+
      needBar('休息',c.needs.rest,'#7fb3c8','rest')+
      needBar('心情',c.needs.mood,'#e8a33d','mood')+
      '<div class="act"><button id="infoCenter">镜头跟随</button>'+
      '<button class="ghost" id="infoClose2">关闭</button></div>';
  }else if(sel.kind==='terrain'){
    html='<h2>'+(sel.water?'池塘':'地面')+'<small>地形 · ('+sel.gx+','+sel.gz+')</small></h2>'+
      '<div class="desc">'+(sel.water
        ?'一汪静水。殖民者不能走进水里，也不能在水面上建造——这是地形，无法移除。'
        :'林间空地。可以在建造模式里往这里放蓝图，殖民者也会从这里通行。')+'</div>'+
      '<div class="act"><button class="ghost" id="infoClose2" style="flex:1">关闭</button></div>';
  }else{
    var o=sel.obj;
    var titles={tree:'松树',rock:'岩石',berry:'浆果丛',wall:'原木墙',bed:'简易床',campfire:'篝火'};
    var descs={
      tree:'砍伐可得 12 木材。木材是建造的主要材料。也可以快速清除（无产出）腾地方。',
      rock:'开采可得 10 石材。篝火需要石材垒灶。也可以快速清除（无产出）腾地方。',
      berry:'采摘可得 8 食物。饿了的殖民者会自己吃营地存粮。也可以快速清除（无产出）腾地方。',
      wall:'挡风遮雨的原木墙。围出一个院子，营地才像个家。拆除返还 2 木材。',
      bed:'殖民者睡在床上恢复得快得多，心情也更好。拆除返还 4 木材。',
      campfire:'取暖、做饭、聚会的地方。不能直接添加木头——设定维持阈值（0–20 天），燃料还剩 1 天时殖民者会自动添柴补到阈值；阈值 0 则不添、烧完熄灭。拆除返还 2 石材、1 木材。'};
    html='<h2>'+titles[o.type]+(o.built?'':'<small>蓝图 · 待施工</small>')+'</h2>'+
      '<div class="desc">'+descs[o.type]+'</div>';
    if(!o.built)html+='<div class="desc">需要材料：'+costText(COSTS[o.type])+'</div>';
    if(o.built&&o.type==='campfire'){
      html+='<div class="desc" id="infoFuel" style="color:var(--amber2)">'+fuelText(o)+'</div>';
      html+='<div class="fuelctl"><div class="fuelrow">'+
        '<span class="flab">维持阈值<small>剩 1 天时自动添柴补到此值 · 上限 20 天</small></span>'+
        '<button id="fuelMinus" aria-label="降低维持阈值">−</button>'+
        '<b id="fuelTargetVal">'+o.fuelTarget+' 天</b>'+
        '<button id="fuelPlus" aria-label="提高维持阈值">+</button></div>'+
        '<input type="range" id="fuelRange" min="0" max="20" step="1" value="'+
        o.fuelTarget+'" aria-label="篝火维持阈值（天）">'+
        '<div class="fstatus" id="fuelStatus">'+fuelStatusText(o)+'</div></div>';
    }
    html+='<div class="desc" id="infoProg" style="color:var(--amber2)"></div>';
    if(YIELD[o.type]){
      if(o.clearing)
        html+='<div class="act"><button id="infoClear">取消清除</button>'+
          '<button class="ghost" id="infoClose2">关闭</button></div>';
      else if(o.marked)
        html+='<div class="act"><button id="infoMark">取消标记</button>'+
          '<button class="ghost" id="infoClose2">关闭</button></div>';
      else
        html+='<div class="act"><button id="infoMark">标记'+MARKVERB[o.type]+'</button>'+
          '<button class="ghost" id="infoClear">清除</button>'+
          '<button class="ghost" id="infoClose2">关闭</button></div>';
    }else if(!o.built){
      html+='<div class="act"><button id="infoCancel">取消蓝图'+
        (o.paid?'（退材料）':'')+'</button>'+
        '<button class="ghost" id="infoClose2">关闭</button></div>';
    }else if(o.demolish){
      html+='<div class="act"><button id="infoDemolish">取消拆除</button>'+
        '<button class="ghost" id="infoClose2">关闭</button></div>';
    }else{
      html+='<div class="act"><button id="infoDemolish">拆除'+titles[o.type]+
        '（返 '+costText(REFUND[o.type])+ '）</button>'+
        '<button class="ghost" id="infoClose2">关闭</button></div>';
    }
  }
  $('infoBody').innerHTML=html;
  $('info').classList.add('show');
  var close=$('infoClose2');
  if(close)close.addEventListener('click',function(){sfx('tap');clearSelection();});
  var center=$('infoCenter');
  if(center)center.addEventListener('click',function(){
    sfx('select');
    if(state.follow===sel.c){state.follow=null;toast('已取消镜头跟随');}
    else{
      state.follow=sel.c;
      cam.target.set(sel.c.x,0,sel.c.z);applyCam();
      toast('镜头跟随 '+sel.c.name+'，拖动视角取消');
    }
    updateInfoDynamic();
  });
  var cancel=$('infoCancel');
  if(cancel)cancel.addEventListener('click',function(){cancelBlueprint(sel.obj);});
  var fuelRange=$('fuelRange');
  if(fuelRange){
    var applyFuelTarget=function(v){
      var o=sel.obj,nv=setFuelTarget(o,v);
      var val=$('fuelTargetVal');if(val)val.textContent=nv+' 天';
      var rg=$('fuelRange');if(rg&&+rg.value!==nv)rg.value=nv;
      var fs=$('fuelStatus');if(fs)fs.innerHTML=fuelStatusText(o);
      var minus=$('fuelMinus'),plus=$('fuelPlus');
      if(minus)minus.disabled=nv<=0;
      if(plus)plus.disabled=nv>=20;
    };
    fuelRange.addEventListener('input',function(){
      applyFuelTarget(+fuelRange.value);});
    fuelRange.addEventListener('change',function(){
      sfx('tap');
      toast('篝火维持阈值设为 '+sel.obj.fuelTarget+' 天'+
        (sel.obj.fuelTarget>0?'，剩 1 天时殖民者自动添柴':'，不会添柴'));
    });
    $('fuelMinus').addEventListener('click',function(){
      sfx('tap');applyFuelTarget(sel.obj.fuelTarget-1);});
    $('fuelPlus').addEventListener('click',function(){
      sfx('tap');applyFuelTarget(sel.obj.fuelTarget+1);});
    applyFuelTarget(sel.obj.fuelTarget);
  }
  var mark=$('infoMark');
  if(mark)mark.addEventListener('click',function(){
    var o=sel.obj;
    var mw=tileToWorld(o.gx,o.gz);
    if(o.marked){unmark(o);sfx('unmark',{x:mw.x,z:mw.z});toast('已取消标记');}
    else if(queueHarvest(o)){toast('已标记，殖民者会来'+MARKVERB[o.type]);sfx('mark',{x:mw.x,z:mw.z});}
    infoKey='';refreshInfo();
  });
  var clearBtn=$('infoClear');
  if(clearBtn)clearBtn.addEventListener('click',function(){
    var o=sel.obj,cw=tileToWorld(o.gx,o.gz);
    if(o.clearing){cancelClear(o);sfx('unmark',{x:cw.x,z:cw.z});toast('已取消清除');}
    else if(queueClear(o)){toast('已下达清除，殖民者会来腾地方（无产出）');sfx('mark',{x:cw.x,z:cw.z});}
    infoKey='';refreshInfo();
  });
  var demoBtn=$('infoDemolish');
  if(demoBtn)demoBtn.addEventListener('click',function(){
    var o=sel.obj,dw=tileToWorld(o.gx,o.gz);
    if(o.demolish){cancelDemolish(o);sfx('unmark',{x:dw.x,z:dw.z});toast('已取消拆除');}
    else if(queueDemolish(o)){
      toast('已下达拆除'+NAMES[o.type]+'，殖民者会来拆（返 '+costText(REFUND[o.type])+'）');
      sfx('mark',{x:dw.x,z:dw.z});
    }
    infoKey='';refreshInfo();
  });
  updateInfoDynamic();
}
$('infoClose').addEventListener('click',function(){sfx('tap');clearSelection();});

/* tools & tray */
