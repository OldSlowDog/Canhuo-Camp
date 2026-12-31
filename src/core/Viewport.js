/* Forced-landscape viewport layer.
   The Muse app container is portrait-locked and screen.orientation
   .lock() is a no-op there, so on portrait phones we rotate the whole
   game ourselves: #app is laid out at logical landscape size
   (viewportHeight x viewportWidth) and CSS-rotated 90deg clockwise.
   The player turns the phone counter-clockwise (top edge to the left,
   charging port on the right) and the picture is upright.
   Every screen-space consumer (picking, pan, pinch, ghost, floats,
   debug overlay) works in LOGICAL coordinates; raw pointer client
   coordinates are converted exactly once, here. Audio mixing projects
   through the camera (NDC), which is already logical. */
export var view={rotated:false,vw:innerWidth,vh:innerHeight,
  w:innerWidth,h:innerHeight};

export function computeViewport(){
  var vw=innerWidth,vh=innerHeight;
  var coarse=window.matchMedia&&
    window.matchMedia('(pointer:coarse)').matches;
  /* portrait phone (or narrow portrait window): render rotated.
     True landscape and desktop wide screens keep the original path. */
  var rotated=vh>vw&&vw<=900&&(coarse||vw<=640);
  view.rotated=rotated;view.vw=vw;view.vh=vh;
  view.w=rotated?vh:vw;
  view.h=rotated?vw:vh;
  return view;
}

export function applyViewport(){
  computeViewport();
  var b=document.body;
  if(b){
    b.classList.toggle('rot90',view.rotated);
    /* layout classes keyed on LOGICAL size: orientation media queries
       see the physical viewport and would miss the rotated layout */
    b.classList.toggle('landscape',view.w>view.h&&view.h<=600);
    /* compact HUD: short landscape screens (Muse container ~730x412
       logical, phones 915x412). World first, HUD is a thin frame. */
    b.classList.toggle('compact',view.w>view.h&&view.h<=600&&view.w<=1100);
    b.classList.toggle('narrow',view.w<=640);
    var s=b.style;
    s.setProperty('--lw',view.w+'px');
    s.setProperty('--lh',view.h+'px');
    s.setProperty('--pw',view.vw+'px');
    s.setProperty('--ph',view.vh+'px');
  }
  return view;
}

/* physical client coords -> logical game coords.
   Rotated mapping (CSS rotate(90deg), origin 0 0, left=vw):
     physical = (vw - logicalY, logicalX)
   so logical = (physicalY, vw - physicalX). Deltas follow:
     logicalDx = physicalDy, logicalDy = -physicalDx. */
export function toLogical(px,py){
  return view.rotated?{x:py,y:view.vw-px}:{x:px,y:py};
}
export function toPhysical(x,y){
  return view.rotated?{x:view.vw-y,y:x}:{x:x,y:y};
}

applyViewport();
