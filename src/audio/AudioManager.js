import { PRIO, SFX_GAP, SIM_KINDS, WORK_KINDS } from '../content/sfx.js';
import { last } from '../core/Game.js';
import { WIND, env, fires, state } from '../core/World.js';
import { dbgSoundEvent } from '../debug/DebugOverlay.js';
import { applyCam, cam, camera } from '../rendering/CameraController.js';
import { fireFactor } from '../systems/EnvironmentSystem.js';
import { tileToWorld } from '../world/Grid.js';
import { terrain } from '../world/Terrain.js';

/* ---- procedural audio: WebAudio synthesis only, no audio files ----
   Spatial mix model: an event's loudness/clarity follow how close it
   is to screen centre and how far the camera is zoomed in. Zoomed in
   = fewer, louder, brighter, drier voices (focus); zoomed out = more
   sources across the camp coexist, each quieter, darker and wetter
   (breadth), under explicit priority tiers so it never turns chaotic:
   P0 UI/invalid/low-fuel warning, P1 placed/complete/relight,
   P2 work hits, P3 berry/tick/eat/sleep, P4 ambience detail.
   Voice caps shrink as you zoom in; overflow steals the lowest
   priority + lowest centre-weight voice; P0 ducks work+ambience. */
export var AC=null,masterGain=null,uiGain=null,workGain=null,ambGain=null;
export var duckGain=null,mixGain=null,reverbIn=null,noiseBuf=null,ambNodes=null;
export var audioMuted=false,audioUnlocked=false,hiddenSuspended=false;
export const audioState={activeVoices:0};
export var lastSfxAt={},lastWorkAt=-9,audioParamT=0;
export var nextBirdAt=0,nextCricketAt=0,nextCrackleAt=0,fireAudioLevel=0,fireAudioPan=0;
export var fireAudioMix=null,fireAudioPos=null;
/* smoothed zoom for the mix: 0 = fully out (camDist 54), 1 = fully in (13) */
export var mixZoom=0,voiceGroups=[],currentGroup=null;
export function zoomTOf(){return Math.max(0,Math.min(1,
  Math.log(54/cam.dist)/Math.log(54/13)));}
mixZoom=zoomTOf();
export function lerp(a,b,t){return a+(b-a)*t;}
export function voiceCaps(){return{
  total:Math.round(lerp(10,5,mixZoom)),
  work:Math.round(lerp(6,2,mixZoom)),
  detail:Math.round(lerp(4,1,mixZoom))};}
export var audioStats={contextState:'none',muted:false,ambienceStarted:false,
  scheduledVoices:0,throttled:0,activeVoices:0,counts:{},
  gains:{wind:0,leaves:0,fire:0,pond:0},
  mix:{zoomT:mixZoom,caps:voiceCaps(),groups:0,workGroups:0},
  last:null,dropped:{0:0,1:0,2:0,3:0,4:0},stolen:0,ducks:0,
  lastStealFadeMs:0,
  clip:{ready:false,duration:0,playing:false,kind:null,starts:0,ends:0,
    completedFull:0,ignored:0,queued:0,lastStartAt:null,lastEndAt:null,
    expectedEndAt:null,lastPlayedFor:null}};
window.__campAudio=audioStats;
export function makeNoiseBuffer(ac){
  var len=Math.floor(ac.sampleRate*2.5),buf=ac.createBuffer(1,len,ac.sampleRate);
  var d=buf.getChannelData(0),last=0,i,white;
  for(i=0;i<len;i++){
    white=Math.random()*2-1;
    last=(last+0.022*white)/1.022;          /* pinkish body */
    d[i]=Math.max(-1,Math.min(1,last*3.4+white*0.16));
  }
  var fade=Math.floor(ac.sampleRate*0.06);  /* blend loop seam */
  for(i=0;i<fade;i++){
    var k=i/fade;
    d[i]=d[i]*k+d[len-fade+i]*(1-k);
  }
  return buf;
}
export function startAmbience(){
  if(!AC||ambNodes)return;
  function loop(type,freq,q){
    var src=AC.createBufferSource();
    src.buffer=noiseBuf;src.loop=true;
    src.playbackRate.value=0.92+Math.random()*0.16;
    var f=AC.createBiquadFilter();f.type=type;f.frequency.value=freq;f.Q.value=q;
    var g=AC.createGain();g.gain.value=0;
    src.connect(f);f.connect(g);g.connect(ambGain);src.start();
    return{src:src,filter:f,gain:g};
  }
  function lfo(rate,depth,param){
    var o=AC.createOscillator(),g=AC.createGain();
    o.type='sine';o.frequency.value=rate;g.gain.value=depth;
    o.connect(g);g.connect(param);o.start();
    return o;
  }
  ambNodes={
    wind:loop('lowpass',380,0.4),
    leaves:loop('bandpass',2900,0.45),
    fire:loop('bandpass',820,0.55),
    pond:loop('lowpass',640,0.5),
    lfos:[]
  };
  ambNodes.lfos.push(lfo(0.07,110,ambNodes.wind.filter.frequency));
  ambNodes.lfos.push(lfo(0.11,0.005,ambNodes.wind.gain.gain));
  ambNodes.lfos.push(lfo(0.17,0.0035,ambNodes.leaves.gain.gain));
  ambNodes.lfos.push(lfo(0.09,130,ambNodes.pond.filter.frequency));
  var now=AC.currentTime;
  nextBirdAt=now+2.5+Math.random()*4;
  nextCricketAt=now+1;
  nextCrackleAt=now+0.4;
  audioStats.ambienceStarted=true;
}
export function audio(){
  if(!AC){
    try{
      AC=new(window.AudioContext||window.webkitAudioContext)();
      var comp=AC.createDynamicsCompressor();
      comp.threshold.value=-18;comp.knee.value=18;comp.ratio.value=4;
      comp.attack.value=0.003;comp.release.value=0.24;
      masterGain=AC.createGain();
      masterGain.gain.value=audioMuted?0:0.85;
      /* P0/P1 stay clear of the duck; work+ambience sit behind it */
      uiGain=AC.createGain();uiGain.gain.value=0.9;
      workGain=AC.createGain();workGain.gain.value=0.9;
      ambGain=AC.createGain();ambGain.gain.value=0.85;
      duckGain=AC.createGain();duckGain.gain.value=1;
      mixGain=AC.createGain();mixGain.gain.value=1;
      uiGain.connect(masterGain);
      workGain.connect(duckGain);ambGain.connect(duckGain);
      duckGain.connect(mixGain);mixGain.connect(masterGain);
      masterGain.connect(comp);comp.connect(AC.destination);
      /* short generated-impulse reverb: edge / zoomed-out voices send
         more, centre / zoomed-in voices stay dry and focused */
      var irLen=Math.floor(AC.sampleRate*1.25);
      var ir=AC.createBuffer(2,irLen,AC.sampleRate);
      for(var ch=0;ch<2;ch++){
        var d=ir.getChannelData(ch);
        for(var i=0;i<irLen;i++){
          var t=i/irLen;
          d[i]=(Math.random()*2-1)*Math.pow(1-t,2.6)*0.55;
        }
      }
      var verb=AC.createConvolver();verb.buffer=ir;
      var verbLP=AC.createBiquadFilter();
      verbLP.type='lowpass';verbLP.frequency.value=2600;verbLP.Q.value=0.4;
      var verbOut=AC.createGain();verbOut.gain.value=0.5;
      reverbIn=AC.createGain();reverbIn.gain.value=1;
      reverbIn.connect(verb);verb.connect(verbLP);
      verbLP.connect(verbOut);verbOut.connect(masterGain);
      noiseBuf=makeNoiseBuffer(AC);
      renderFeedbackClip();
      startAmbience();
      /* silent buffer: classic iOS unlock */
      var ub=AC.createBuffer(1,1,AC.sampleRate),us=AC.createBufferSource();
      us.buffer=ub;us.connect(AC.destination);us.start();
    }catch(e){AC=null;}
  }
  if(AC){
    audioUnlocked=true;
    if(AC.state==='suspended'&&!document.hidden){
      var pr=AC.resume();if(pr&&pr.catch)pr.catch(function(){});
    }
    audioStats.contextState=AC.state;
  }
  return AC;
}
export function setMuted(m){
  audioMuted=m;audioStats.muted=m;
  var btn=document.getElementById('muteBtn');
  if(btn){
    btn.classList.toggle('muted',m);
    btn.setAttribute('aria-pressed',m?'true':'false');
    btn.setAttribute('aria-label',m?'打开音效':'关闭音效');
    btn.title=m?'音效关':'音效开';
  }
  if(AC&&masterGain){holdParam(masterGain.gain,AC.currentTime);
    masterGain.gain.setTargetAtTime(m?0:0.85,AC.currentTime,0.03);}
}
document.getElementById('muteBtn').addEventListener('click',function(){
  if(audioMuted){audio();setMuted(false);sfx('select');}
  else setMuted(true);
});
document.addEventListener('visibilitychange',function(){
  if(!AC)return;
  if(document.hidden){
    hiddenSuspended=true;
    var pr=AC.suspend();if(pr&&pr.catch)pr.catch(function(){});
  }else if(hiddenSuspended&&audioUnlocked){
    hiddenSuspended=false;
    var pr2=AC.resume();if(pr2&&pr2.catch)pr2.catch(function(){});
  }
  audioStats.contextState=AC.state;
});
/* any later tap re-resumes after an OS interruption (not while hidden) */
window.addEventListener('pointerdown',function(){
  if(audioUnlocked&&AC&&AC.state==='suspended'&&!document.hidden)audio();
},true);
export var mixV=new THREE.Vector3();
export function mixOf(opts,kind){
  var prio=PRIO[kind]!=null?PRIO[kind]:3;
  if(!opts||opts.x==null)
    return{gain:1,pan:opts&&opts.pan?opts.pan:0,cutoff:16000,send:0.03,
      centerW:1,r:0,prio:prio};
  mixV.set(opts.x,0.8,opts.z).project(camera);
  var nx=mixV.x,ny=mixV.y;
  if(mixV.z>1||mixV.z<-1){nx=(nx<0?-2.2:2.2);ny=0;} /* behind camera */
  var r=Math.hypot(nx,ny);
  /* centre weight: falloff tightens as you zoom in (focus narrows),
     widens as you zoom out (whole camp audible) */
  var k=lerp(0.85,2.4,mixZoom);
  var cw=Math.exp(-k*r*r);
  var floor=lerp(0.38,0.10,mixZoom);
  var dist=Math.hypot(opts.x-cam.target.x,opts.z-cam.target.z);
  var gain=lerp(0.82,1.18,mixZoom)*(floor+(1-floor)*cw)/(1+dist*0.05);
  if(r>1.15)gain*=Math.exp(-(r-1.15)*1.8);      /* off-screen murmur */
  if(prio===4)gain*=0.8;
  if(prio===0)gain=Math.max(gain,0.55);          /* warnings always heard */
  if(prio===1)gain=Math.max(gain,0.32);
  var clarity=Math.pow(cw,lerp(0.7,1.3,mixZoom))*lerp(0.75,1,mixZoom);
  var cutoff=prio===0?16000:900*Math.pow(14000/900,Math.min(1,clarity));
  var sendBase=[0.04,0.12,0.22,0.3,0.4][prio];
  var send=sendBase*Math.max(0.15,Math.min(1.1,1.15-cw))*lerp(1.25,0.45,mixZoom);
  var pan=Math.max(-0.85,Math.min(0.85,nx*0.75));
  if(prio===0)pan*=0.5;
  return{gain:gain,pan:pan,cutoff:cutoff,send:send,centerW:cw,r:r,prio:prio};
}
export function voiceOut(opts){
  var g=AC.createGain();
  g.gain.value=0;  /* never the default 1: a delayed tone whose silent
                      envelope gets cancelled must not blast at full gain */
  var lp=AC.createBiquadFilter();
  lp.type='lowpass';lp.Q.value=0.4;
  lp.frequency.value=(opts&&opts._cutoff)||16000;
  g.connect(lp);
  var dest=opts&&opts._prio!=null&&opts._prio<=1?uiGain:
    (opts&&opts._prio===4||(opts&&opts.amb))?ambGain:workGain;
  if(AC.createStereoPanner){
    var p=AC.createStereoPanner();
    p.pan.value=opts&&opts._pan?opts._pan:0;
    lp.connect(p);p.connect(dest);
  }else lp.connect(dest);
  if(reverbIn&&opts&&opts._send>0.004){
    var sg=AC.createGain();sg.gain.value=opts._send;
    lp.connect(sg);sg.connect(reverbIn);
  }
  if(currentGroup)currentGroup.gains.push(g);
  return g;
}
/* Hold a param at its CURRENT value before re-scheduling. Plain
   cancelScheduledValues() during a ramp drops the ramp and the value
   jumps back to the last scheduled point (often the envelope peak) —
   that step is itself a click/pop transient, worst on high partials.
   cancelAndHoldAtTime (or pinning .value) avoids the jump. */
export function holdParam(param,now){
  try{
    if(param.cancelAndHoldAtTime)param.cancelAndHoldAtTime(now);
    else{var v=param.value;param.cancelScheduledValues(now);
      param.setValueAtTime(v,now);}
  }catch(e){}
}
/* ---- one complete feedback clip (resource gain / build complete) ----
   The old bell "ding" lived here. It is now ONE clip rendered once
   with OfflineAudioContext into a single AudioBuffer (soft wood
   knocks + rustle, envelopes baked in, zero at both ends) and played
   start-to-finish as a single BufferSource. It is deliberately NOT
   in voiceGroups: voice stealing, caps and clearVoices can never
   cut it, and nothing ever calls stop() on it — once started it
   always reaches its natural end. Retrigger while playing is
   ignored (a build-complete may queue at most one). Mute/master and
   the centre/zoom gain+pan sampled at clip start still apply. */
export var feedbackClip={buffer:null,rendering:false,playing:false,queued:null,
  kind:null,startedAt:0,endsAt:0};
export function renderFeedbackClip(){
  if(!AC||feedbackClip.buffer||feedbackClip.rendering)return;
  var OAC=window.OfflineAudioContext||window.webkitOfflineAudioContext;
  if(!OAC)return;
  feedbackClip.rendering=true;
  var dur=0.5,sr=AC.sampleRate;
  var oc=new OAC(1,Math.ceil(sr*dur),sr);
  var nb=makeNoiseBuffer(oc);
  var out=oc.createGain();out.gain.value=1;out.connect(oc.destination);
  function env(g,t0,peak,attack,d){
    g.gain.setValueAtTime(0.0001,t0);
    g.gain.linearRampToValueAtTime(peak,t0+attack);
    g.gain.exponentialRampToValueAtTime(0.0001,t0+d);
  }
  function knock(t0,f0,f1,d,vol){
    var o=oc.createOscillator(),g=oc.createGain();
    o.type='triangle';
    o.frequency.setValueAtTime(f0,t0);
    o.frequency.exponentialRampToValueAtTime(f1,t0+d);
    env(g,t0,vol,0.008,d);
    o.connect(g);g.connect(out);o.start(t0);o.stop(t0+d+0.03);
  }
  function rustle(t0,type,f0,f1,q,d,vol){
    var src=oc.createBufferSource();src.buffer=nb;src.loop=true;
    var f=oc.createBiquadFilter();f.type=type;f.Q.value=q;
    f.frequency.setValueAtTime(f0,t0);
    if(f1&&f1!==f0)f.frequency.exponentialRampToValueAtTime(f1,t0+d);
    var g=oc.createGain();env(g,t0,vol,0.012,d);
    src.connect(f);f.connect(g);g.connect(out);
    src.start(t0,0.37);src.stop(t0+d+0.03);
  }
  knock(0,168,92,0.14,0.075);
  rustle(0,'bandpass',760,500,0.8,0.09,0.04);
  rustle(0.02,'bandpass',880,620,0.6,0.16,0.012);
  knock(0.11,224,150,0.12,0.045);
  rustle(0.11,'lowpass',560,370,0.6,0.08,0.024);
  knock(0.24,196,132,0.11,0.02);
  rustle(0.24,'lowpass',640,420,0.6,0.22,0.008);
  var done=function(buf){
    feedbackClip.buffer=buf;feedbackClip.rendering=false;
    audioStats.clip.ready=true;audioStats.clip.duration=buf.duration;
    var q=feedbackClip.queued;feedbackClip.queued=null;
    if(q)playFeedbackClip(q.kind,q.opts);
  };
  try{
    var pr=oc.startRendering();
    if(pr&&pr.then)pr.then(done).catch(function(){
      feedbackClip.rendering=false;});
    else{oc.oncomplete=function(ev){done(ev.renderedBuffer);};}
  }catch(e){feedbackClip.rendering=false;}
}
export function playFeedbackClip(kind,opts){
  opts=opts||{};
  var mix=mixOf(opts,kind);
  var pos=opts.x!=null?{x:opts.x,z:opts.z}:null;
  function log(status,reason){
    dbgSoundEvent({kind:kind,prio:mix.prio,gain:mix.gain,pan:mix.pan,
      send:mix.send,centerW:mix.centerW,x:pos?pos.x:null,
      z:pos?pos.z:null,status:status,reason:reason});
  }
  if(!feedbackClip.buffer){
    renderFeedbackClip();
    if(!feedbackClip.queued){
      feedbackClip.queued={kind:kind,opts:opts};
      audioStats.clip.queued++;
      log('queue','完整播放·渲染中排队1个');
      return true;
    }
    audioStats.clip.ignored++;
    log('drop','完整播放·渲染中忽略重触发');
    return false;
  }
  if(feedbackClip.playing){
    if(kind==='done'&&!feedbackClip.queued){
      feedbackClip.queued={kind:kind,opts:opts};
      audioStats.clip.queued++;
      log('queue','完整播放·排队1个');
      return true;
    }
    audioStats.clip.ignored++;
    log('drop','完整播放中·忽略重触发');
    return false;
  }
  var now=AC.currentTime,dur=feedbackClip.buffer.duration;
  var src=AC.createBufferSource();src.buffer=feedbackClip.buffer;
  var scale=(kind==='done'?1:0.38)*(opts.volScale||1);
  var g=voiceOut({_gain:mix.gain*scale,_pan:mix.pan,_cutoff:mix.cutoff,
    _send:mix.send,_prio:mix.prio});
  g.gain.value=mix.gain*scale;   /* sampled once, at clip start */
  src.connect(g);
  feedbackClip.playing=true;feedbackClip.kind=kind;
  feedbackClip.startedAt=now;feedbackClip.endsAt=now+dur;
  audioState.activeVoices++;audioStats.activeVoices=audioState.activeVoices;
  audioStats.clip.playing=true;audioStats.clip.kind=kind;
  audioStats.clip.starts++;audioStats.clip.lastStartAt=now;
  audioStats.clip.expectedEndAt=now+dur;
  audioStats.clip.lastPlayedFor=kind;
  audioStats.counts[kind]=(audioStats.counts[kind]||0)+1;
  audioStats.last={kind:kind,prio:mix.prio,gain:mix.gain,pan:mix.pan,
    cutoff:Math.round(mix.cutoff),send:mix.send,centerW:mix.centerW,
    r:mix.r,zoomT:mixZoom,clip:true};
  log('play','完整播放开始 '+dur.toFixed(2)+'s');
  src.onended=function(){
    /* natural end only: stop() is never called on this source */
    feedbackClip.playing=false;feedbackClip.kind=null;
    audioState.activeVoices=Math.max(0,audioState.activeVoices-1);
    audioStats.activeVoices=audioState.activeVoices;
    audioStats.clip.playing=false;audioStats.clip.kind=null;
    audioStats.clip.ends++;audioStats.clip.lastEndAt=AC.currentTime;
    if(AC.currentTime>=feedbackClip.endsAt-0.03)
      audioStats.clip.completedFull++;
    dbgSoundEvent({kind:kind,prio:mix.prio,gain:mix.gain,pan:mix.pan,
      send:mix.send,centerW:mix.centerW,x:pos?pos.x:null,
      z:pos?pos.z:null,status:'ended',
      reason:'完整播放结束 '+dur.toFixed(2)+'s'});
    var q=feedbackClip.queued;feedbackClip.queued=null;
    if(q&&!audioMuted&&AC.state==='running')
      playFeedbackClip(q.kind,q.opts);
  };
  src.start(now);   /* no stop(): plays to completion, always */
  return true;
}
export function pruneGroups(now){
  for(var i=voiceGroups.length-1;i>=0;i--){
    var g=voiceGroups[i];
    if(g.remaining<=0||now>g.endsAt+0.15)voiceGroups.splice(i,1);
  }
}
export function stealGroup(g,now){
  /* THE piercing ding: the old code cancelScheduledValues()'d the
     decay envelope, so gain snapped BACK to the envelope peak before
     decaying — a stolen sound got louder, then died. Worse, a delayed
     not-yet-started second tone (mark 990Hz at +55ms, relight 784Hz…)
     had its silent envelope cancelled, gain returned to the default
     1, and if its start fell inside the 70ms stop window it blasted
     far above its designed peak (0.01–0.04). Fix: pin the current
     value with cancelAndHoldAtTime, ramp 25ms to silence, stop after
     the fade; not-yet-started sources are silenced at gain 0 and
     stopped before their start so they never sound at all. A stolen
     voice can now never exceed its pre-steal gain. */
  g.remaining=0;
  var fade=0.025,preGain=[],delayedSilenced=0,handled=[];
  g.srcs.forEach(function(src){
    var gn=src._gainNode;
    if(gn)handled.push(gn);
    if(src._startAt!=null&&src._startAt>now){
      delayedSilenced++;
      if(gn)try{holdParam(gn.gain,now);
        gn.gain.setValueAtTime(0,now);}catch(e){}
      try{src.stop(now+0.001);}catch(e){}  /* before its start */
    }else{
      if(gn){preGain.push(gn.gain.value);
        try{holdParam(gn.gain,now);
          gn.gain.linearRampToValueAtTime(0.0001,now+fade);}catch(e){}}
      try{src.stop(now+fade+0.015);}catch(e){}
    }
    if(src._counted){src._counted=false;
      audioState.activeVoices=Math.max(0,audioState.activeVoices-1);}
  });
  g.gains.forEach(function(gn){
    if(handled.indexOf(gn)>=0)return;
    try{holdParam(gn.gain,now);
      gn.gain.linearRampToValueAtTime(0.0001,now+fade);}catch(e){}
  });
  audioStats.lastStealFadeMs=fade*1000;
  audioStats.lastSteal={kind:g.kind,at:now,fadeMs:fade*1000,
    preGain:preGain,delayedSilenced:delayedSilenced};
  var i=voiceGroups.indexOf(g);if(i>=0)voiceGroups.splice(i,1);
  audioStats.stolen++;audioStats.activeVoices=audioState.activeVoices;
  dbgSoundEvent({kind:g.kind,prio:g.prio,gain:g.gain||0,pan:g.pan||0,
    send:g.send||0,centerW:g.centerW,x:g.x,z:g.z,status:'steal',reason:'被抢占'});
}
/* priority admission: caps shrink zoomed-in, grow zoomed-out; overflow
   steals lowest priority + lowest centre-weight, else drops the new
   voice. P0 always admitted and ducks work+ambience briefly. */
export function admitVoice(kind,mix,pos){
  var now=AC.currentTime;
  pruneGroups(now);
  var caps=voiceCaps(),prio=mix.prio;
  function count(cat){
    var n=0;
    voiceGroups.forEach(function(g){
      if(cat==='total')n++;
      else if(cat==='work'&&(g.prio===2||g.prio===3))n++;
      else if(cat==='detail'&&g.prio===4)n++;
    });
    return n;
  }
  var over=[];
  if(count('total')>=caps.total)over.push('total');
  if((prio===2||prio===3)&&count('work')>=caps.work)over.push('work');
  if(prio===4&&count('detail')>=caps.detail)over.push('detail');
  if(over.length&&prio===0){
    /* P0 always plays, but steals the weakest voice rather than
       pushing the total past its cap */
    var weakest=null;
    voiceGroups.forEach(function(g){
      if(g.prio===0)return;
      if(!weakest||g.prio>weakest.prio||
        (g.prio===weakest.prio&&g.centerW<weakest.centerW))weakest=g;
    });
    if(weakest)stealGroup(weakest,now);
  }else if(over.length&&prio>0){
    var victim=null;
    voiceGroups.forEach(function(g){
      var frees=over.every(function(cat){
        return cat==='total'||(cat==='work'&&(g.prio===2||g.prio===3))||
          (cat==='detail'&&g.prio===4);});
      if(!frees)return;
      var stealable=g.prio>prio||
        (g.prio===prio&&g.centerW<mix.centerW-0.08);
      if(!stealable)return;
      if(!victim||g.prio>victim.prio||
        (g.prio===victim.prio&&g.centerW<victim.centerW))victim=g;
    });
    if(victim)stealGroup(victim,now);
    else{
      audioStats.throttled++;audioStats.dropped[prio]++;
      audioStats.lastDropReason=over.join('/')+'声部上限';
      return null;
    }
  }
  var group={kind:kind,prio:prio,centerW:mix.centerW,start:now,
    endsAt:now+0.4,remaining:0,gains:[],srcs:[],
    gain:mix.gain,pan:mix.pan,send:mix.send,cutoff:mix.cutoff,
    x:pos?pos.x:null,z:pos?pos.z:null};
  voiceGroups.push(group);
  if(prio===0&&duckGain){
    holdParam(duckGain.gain,now);
    duckGain.gain.setTargetAtTime(0.55,now,0.015);
    duckGain.gain.setTargetAtTime(1,now+0.3,0.2);
    audioStats.ducks++;
  }
  audioStats.mix.groups=voiceGroups.length;
  audioStats.mix.workGroups=count('work');
  return group;
}
export function trackVoice(src,dur,gainNode,startAt){
  audioState.activeVoices++;audioStats.scheduledVoices++;
  audioStats.activeVoices=audioState.activeVoices;
  src._counted=true;
  src._gainNode=gainNode||null;
  src._startAt=startAt!=null?startAt:AC.currentTime;
  var g=currentGroup;
  if(g){
    g.remaining++;g.srcs.push(src);
    g.endsAt=Math.max(g.endsAt,AC.currentTime+(dur||0.3)+0.1);
  }
  src.onended=function(){
    if(src._counted){src._counted=false;
      audioState.activeVoices=Math.max(0,audioState.activeVoices-1);
      audioStats.activeVoices=audioState.activeVoices;}
    if(g)g.remaining=Math.max(0,g.remaining-1);
  };
}
export function tone(f0,f1,dur,type,vol,delay,opts){
  if(audioState.activeVoices>=44)return false;
  var st=AC.currentTime+(delay||0);
  var o=AC.createOscillator(),g=voiceOut(opts);
  o.type=type||'sine';
  o.frequency.setValueAtTime(Math.max(30,f0),st);
  o.frequency.exponentialRampToValueAtTime(Math.max(30,f1),st+dur);
  var peak=Math.max(0.0002,vol*(opts&&opts._gain!=null?opts._gain:1));
  g.gain.setValueAtTime(0.0001,st);
  g.gain.linearRampToValueAtTime(peak,st+Math.min(0.01,dur*0.3));
  g.gain.exponentialRampToValueAtTime(0.0001,st+dur);
  o.connect(g);trackVoice(o,(delay||0)+dur,g,st);
  o.start(st);o.stop(st+dur+0.03);
  return true;
}
export function noiseHit(dur,type,f0,f1,q,vol,delay,opts){
  if(audioState.activeVoices>=44)return false;
  var st=AC.currentTime+(delay||0);
  var src=AC.createBufferSource();
  src.buffer=noiseBuf;src.loop=true;
  src.playbackRate.value=(opts&&opts.rate)||1;
  var f=AC.createBiquadFilter();
  f.type=type;f.Q.value=q||0.7;
  f.frequency.setValueAtTime(Math.max(40,f0),st);
  if(f1&&f1!==f0)
    f.frequency.exponentialRampToValueAtTime(Math.max(40,f1),st+dur);
  var g=voiceOut(opts);
  var peak=Math.max(0.0002,vol*(opts&&opts._gain!=null?opts._gain:1));
  g.gain.setValueAtTime(0.0001,st);
  g.gain.linearRampToValueAtTime(peak,st+Math.min(0.012,dur*0.3));
  g.gain.exponentialRampToValueAtTime(0.0001,st+dur);
  src.connect(f);f.connect(g);trackVoice(src,(delay||0)+dur,g,st);
  src.start(st,Math.random()*1.8);src.stop(st+dur+0.03);
  return true;
}
export function sfx(kind,opts){
  if(!AC||audioMuted||AC.state!=='running')return false;
  opts=opts||{};
  var mix=mixOf(opts,kind);
  var dbgPos=opts.x!=null?{x:opts.x,z:opts.z}:null;
  function dbgDrop(reason){
    dbgSoundEvent({kind:kind,prio:mix.prio,gain:mix.gain,pan:mix.pan,
      send:mix.send,centerW:mix.centerW,x:dbgPos?dbgPos.x:null,
      z:dbgPos?dbgPos.z:null,status:'drop',reason:reason});
  }
  if(SIM_KINDS[kind]&&state.speed===0){
    audioStats.throttled++;dbgDrop('暂停中');return false;
  }
  var now=AC.currentTime,gap=SFX_GAP[kind]||0.1;
  /* same-type cooldowns tighten zoomed-in (one focused source),
     loosen zoomed-out (camp-wide coexistence) */
  if(mix.prio>=2)gap*=lerp(0.8,1.7,mixZoom);
  if(lastSfxAt[kind]!=null&&now-lastSfxAt[kind]<gap){
    audioStats.throttled++;audioStats.dropped[mix.prio]++;
    dbgDrop('同类冷却');return false;
  }
  if(WORK_KINDS[kind]&&now-lastWorkAt<lerp(0.07,0.22,mixZoom)){
    audioStats.throttled++;audioStats.dropped[mix.prio]++;
    dbgDrop('干活限流');return false;
  }
  if(kind==='gain'||kind==='done'){
    /* one pre-rendered clip, played in full, exempt from stealing */
    var played=playFeedbackClip(kind,opts);
    if(played)lastSfxAt[kind]=now;
    return played;
  }
  var group=admitVoice(kind,mix,dbgPos);
  if(!group){dbgDrop(audioStats.lastDropReason||'声部上限');return false;}
  dbgSoundEvent({kind:kind,prio:mix.prio,gain:mix.gain,pan:mix.pan,
    send:mix.send,centerW:mix.centerW,x:dbgPos?dbgPos.x:null,
    z:dbgPos?dbgPos.z:null,status:'play'});
  lastSfxAt[kind]=now;
  if(WORK_KINDS[kind])lastWorkAt=now;
  audioStats.counts[kind]=(audioStats.counts[kind]||0)+1;
  audioStats.last={kind:kind,prio:mix.prio,gain:mix.gain,pan:mix.pan,
    cutoff:Math.round(mix.cutoff),send:mix.send,centerW:mix.centerW,
    r:mix.r,zoomT:mixZoom};
  var o={_gain:mix.gain*(opts.volScale||1),_pan:mix.pan,_cutoff:mix.cutoff,
    _send:mix.send,_prio:mix.prio,amb:opts.amb,rate:opts.rate};
  currentGroup=group;
  var p=WORK_KINDS[kind]?(0.94+Math.random()*0.12):(0.98+Math.random()*0.04);
  if(kind==='tap'){
    tone(215*p,150*p,0.055,'triangle',0.045,0,o);
    noiseHit(0.045,'lowpass',900,500,0.6,0.04,0,o);
  }else if(kind==='select'){
    tone(520*p,665*p,0.09,'sine',0.034,0,o);
    noiseHit(0.04,'lowpass',1400,800,0.6,0.018,0,o);
  }else if(kind==='mark'){
    tone(660*p,880*p,0.11,'sine',0.042,0,o);
    tone(990*p,990*p,0.08,'sine',0.026,0.055,o);
  }else if(kind==='unmark'){
    tone(620*p,415*p,0.11,'sine',0.036,0,o);
  }else if(kind==='deny'){
    tone(122*p,72*p,0.16,'triangle',0.085,0,o);
    noiseHit(0.12,'lowpass',320,180,0.6,0.055,0,o);
  }else if(kind==='place'){
    tone(185*p,98*p,0.11,'triangle',0.075,0,o);
    noiseHit(0.07,'bandpass',720,480,0.8,0.04,0,o);
    tone(440*p,440*p,0.07,'sine',0.022,0.05,o);
  }else if(kind==='cancel'){
    tone(385*p,245*p,0.12,'sine',0.036,0,o);
    noiseHit(0.08,'lowpass',650,380,0.6,0.026,0,o);
  }else if(kind==='fuel'||kind==='relight'){
    var rel=kind==='relight';
    noiseHit(rel?0.6:0.45,'bandpass',rel?300:360,rel?1750:1300,0.7,
      rel?0.075:0.062,0,o);
    noiseHit(0.05,'highpass',1900,1900,0.7,0.026,0.16,o);
    noiseHit(0.04,'highpass',2300,2300,0.7,0.02,0.3,o);
    if(rel){
      tone(523,523,0.16,'sine',0.032,0.18,o);
      tone(784,784,0.2,'sine',0.026,0.3,o);
    }
  }else if(kind==='warn'){
    tone(392,392,0.18,'sine',0.032,0,o);
    tone(330,330,0.24,'sine',0.03,0.17,o);
  }else if(kind==='out'){
    noiseHit(0.5,'bandpass',1250,300,0.7,0.034,0,o);
    tone(225,112,0.32,'sine',0.024,0,o);
  }else if(kind==='chop'){
    tone(148*p,58*p,0.1,'triangle',0.105,0,o);
    noiseHit(0.07,'lowpass',1150,520,0.7,0.065,0,o);
    noiseHit(0.16,'bandpass',2650,1900,0.6,0.024,0.012,o);
  }else if(kind==='stone'){
    tone(625*p,435*p,0.07,'sine',0.042,0,o);
    tone(1250*p,980*p,0.04,'sine',0.016,0,o);
    noiseHit(0.045,'highpass',2400,2400,0.7,0.032,0,o);
  }else if(kind==='berry'){
    noiseHit(0.15,'bandpass',1850,1250,0.6,0.034,0,o);
    tone(525*p,765*p,0.08,'sine',0.027,0.025,o);
  }else if(kind==='build'){
    tone(192*p,96*p,0.08,'triangle',0.082,0,o);
    noiseHit(0.055,'bandpass',920,620,0.9,0.052,0,o);
    if(Math.random()<0.35)
      tone(175*p,92*p,0.06,'triangle',0.03,0.095,o);
  }else if(kind==='eat'){
    tone(305*p,215*p,0.09,'sine',0.03,0,o);
    tone(262*p,192*p,0.09,'sine',0.026,0.13,o);
    noiseHit(0.07,'lowpass',820,500,0.6,0.018,0.02,o);
  }else if(kind==='sleep'){
    tone(332,198,0.5,'sine',0.017,0,o);
    noiseHit(0.42,'lowpass',520,320,0.5,0.011,0,o);
  }else if(kind==='wake'){
    tone(392*p,523*p,0.18,'sine',0.024,0,o);
  }
  currentGroup=null;
  return true;
}
/* ambience crossfade + sparse nature one-shots; runs on real time,
   ducked while paused, loops never restart on speed changes */
export function updateAudio(rawDt){
  /* mix zoom eases toward the camera zoom: no steps while pinching */
  mixZoom+=(zoomTOf()-mixZoom)*(1-Math.exp(-rawDt*4));
  audioStats.mix.zoomT=mixZoom;
  audioStats.mix.caps=voiceCaps();
  if(!AC||!ambNodes)return;
  audioStats.contextState=AC.state;
  if(AC.state!=='running')return;
  var now=AC.currentTime;
  pruneGroups(now);
  audioStats.mix.groups=voiceGroups.length;
  var pauseF=!state.started?0.7:(state.speed===0?0.45:1);
  /* fires summed through the same centre/zoom mix as one-shots:
     zoomed-in on the campfire it dominates the camp-wide bed */
  var contrib=0,best=null,bestAtt=0;
  fires.forEach(function(o){
    if(!o.built)return;
    var f=fireFactor(o);if(f<=0)return;
    var w=tileToWorld(o.gx,o.gz);
    var m=mixOf({x:w.x,z:w.z},'crackle');
    var att=f*m.gain;
    contrib+=att;
    if(att>bestAtt){bestAtt=att;best={mix:m,x:w.x,z:w.z};}
  });
  fireAudioLevel=Math.min(1.2,contrib);
  fireAudioMix=best?best.mix:null;
  fireAudioPos=best?{x:best.x,z:best.z}:null;
  fireAudioPan=best?best.mix.pan:0;
  audioParamT-=rawDt;
  if(audioParamT<=0){
    audioParamT=0.12;
    /* wind/leaves are the broad bed: fuller zoomed out, narrower and
       quieter zoomed in; fire/pond detail clearer zoomed in */
    var breadth=lerp(1.15,0.55,mixZoom);
    var wind=(0.013+0.02*WIND.gust)*(0.72+0.28*env.dayF)*pauseF*breadth;
    var leaves=(0.0035+0.013*env.dayF+0.006*env.duskF)*WIND.gust*pauseF*breadth;
    var fire=0.03*fireAudioLevel*pauseF*(0.78+0.42*env.nightF);
    var pondMix=mixOf(terrain.pondCenter,'crackle');
    var pond=0.02*Math.pow(Math.max(0,pondMix.centerW),0.8)*
      lerp(0.75,1.2,mixZoom)*pauseF;
    ambNodes.wind.gain.gain.setTargetAtTime(wind,now,0.4);
    ambNodes.leaves.gain.gain.setTargetAtTime(leaves,now,0.4);
    ambNodes.fire.gain.gain.setTargetAtTime(fire,now,0.3);
    ambNodes.pond.gain.gain.setTargetAtTime(pond,now,0.4);
    /* redistribute focus, don't just amplify: bus trim eases down as
       centre voices get louder zoomed-in */
    if(mixGain)mixGain.gain.setTargetAtTime(lerp(1.05,0.92,mixZoom),now,0.25);
    var m=audioMuted?0:1;
    audioStats.gains.wind=wind*m;audioStats.gains.leaves=leaves*m;
    audioStats.gains.fire=fire*m;audioStats.gains.pond=pond*m;
  }
  if(audioMuted)return;
  /* P4 detail one-shots go through the same priority admission, so a
     busy camp drops birds/crickets/crackle before any real work */
  function detail(kind,mix,volScale,play,pos){
    var g=admitVoice(kind,mix,pos);
    if(!g){
      dbgSoundEvent({kind:kind,prio:4,gain:mix.gain*volScale,pan:mix.pan,
        send:mix.send,centerW:mix.centerW,x:pos?pos.x:null,z:pos?pos.z:null,
        status:'drop',reason:audioStats.lastDropReason||'声部上限'});
      return false;
    }
    dbgSoundEvent({kind:kind,prio:4,gain:mix.gain*volScale,pan:mix.pan,
      send:mix.send,centerW:mix.centerW,x:pos?pos.x:null,z:pos?pos.z:null,
      status:'play'});
    audioStats.counts[kind]=(audioStats.counts[kind]||0)+1;
    audioStats.last={kind:kind,prio:4,gain:mix.gain*volScale,pan:mix.pan,
      cutoff:Math.round(mix.cutoff),send:mix.send,centerW:mix.centerW,
      r:mix.r,zoomT:mixZoom};
    currentGroup=g;
    play({_gain:mix.gain*volScale,_pan:mix.pan,_cutoff:mix.cutoff,
      _send:mix.send,_prio:4,amb:true});
    currentGroup=null;
    return true;
  }
  if(now>=nextBirdAt){
    if(env.dayF>0.4){
      var bx=cam.target.x+(Math.random()*16-8),bz=cam.target.z+(Math.random()*12-6);
      var bm=mixOf({x:bx,z:bz},'bird');
      var base=2400+Math.random()*1100,n=2+Math.floor(Math.random()*2);
      detail('bird',bm,0.55*pauseF*lerp(1.1,0.7,mixZoom),function(bo){
        for(var i=0;i<n;i++)
          tone(base*(1+i*0.06),base*(1.18+i*0.05),0.11,'sine',0.016,i*0.16,bo);
      },{x:bx,z:bz});
      nextBirdAt=now+4+Math.random()*9;
    }else nextBirdAt=now+2;
  }
  if(now>=nextCricketAt){
    if(env.nightF>0.35){
      var cx=cam.target.x+(Math.random()*14-7),cz=cam.target.z+(Math.random()*10-5);
      var cm=mixOf({x:cx,z:cz},'cricket');
      var cf=4250+Math.random()*650;
      detail('cricket',cm,env.nightF*pauseF*lerp(1.1,0.75,mixZoom),function(co){
        for(var ci=0;ci<3;ci++)
          tone(cf,cf*0.98,0.045,'sine',0.0075,ci*0.085,co);
      },{x:cx,z:cz});
      nextCricketAt=now+0.45+Math.random()*0.75;
    }else nextCricketAt=now+1.5;
  }
  if(now>=nextCrackleAt){
    if(fireAudioLevel>0.04&&fireAudioMix){
      var fm=fireAudioMix;
      detail('crackle',fm,pauseF*lerp(0.85,1.3,mixZoom),function(fo){
        noiseHit(0.028,'highpass',1550+Math.random()*900,0,0.7,
          0.01+0.03*fireAudioLevel,0,fo);
      },fireAudioPos);
      nextCrackleAt=now+0.05+Math.random()*(0.55/(0.25+fireAudioLevel));
    }else nextCrackleAt=now+0.6;
  }
}
/* instrumentation for mix verification (no gameplay effect) */
audioStats.probe=function(x,z,kind){return mixOf({x:x,z:z},kind||'chop');};
audioStats.debug={
  snapZoom:function(dist){cam.dist=dist;applyCam();mixZoom=zoomTOf();
    audioStats.mix.zoomT=mixZoom;audioStats.mix.caps=voiceCaps();},
  resetCooldowns:function(){lastSfxAt={};lastWorkAt=-9;},
  clearVoices:function(){if(AC){var now=AC.currentTime;
    voiceGroups.slice().forEach(function(g){stealGroup(g,now);});}},
  groups:function(){return voiceGroups.map(function(g){
    return{kind:g.kind,prio:g.prio,centerW:g.centerW};});},
  play:function(kind,x,z){return sfx(kind,x==null?{}:{x:x,z:z});},
  now:function(){return AC?AC.currentTime:null;},
  clip:function(){var c=audioStats.clip;return{ready:c.ready,
    duration:c.duration,playing:c.playing,kind:c.kind,starts:c.starts,
    ends:c.ends,completedFull:c.completedFull,ignored:c.ignored,
    queued:c.queued,lastStartAt:c.lastStartAt,lastEndAt:c.lastEndAt,
    expectedEndAt:c.expectedEndAt,lastPlayedFor:c.lastPlayedFor,
    inVoiceGroups:voiceGroups.some(function(g){
      return g.kind==='gain'||g.kind==='done';})};},
  lastSteal:function(){return audioStats.lastSteal||null;}
};

/* jobs */
