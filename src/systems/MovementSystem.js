/* Colonist movement: path following and arrival dispatch. */
export function gotoPath(c,path,onArrive,status,allowObj){
  c.path=path||[];c.onArrive=onArrive;c.state='move';c.wandering=false;
  c.allowObj=allowObj||null;
  c.destTile=c.path.length?c.path[c.path.length-1]:{gx:c.gx,gz:c.gz};
  if(status)c.status=status;
  if(!c.path.length)arrive(c);
}
export function arrive(c){
  var cb=c.onArrive;c.onArrive=null;c.state='idle';c.idleT=0.4;
  if(cb)cb();
}
