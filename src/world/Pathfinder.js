import { H, W, blocked, colonists } from '../core/World.js';
import { key } from './Grid.js';

export function passable(gx,gz,allowObj){
  if(gx<0||gz<0||gx>=W||gz>=H)return false;
  var b=blocked[key(gx,gz)];
  if(!b)return true;
  return allowObj&&b===allowObj;
}
export function findPath(sx,sz,tx,tz,allowObj){
  if(sx===tx&&sz===tz)return[];
  var open=[{x:sx,z:sz,g:0,f:0,p:null}],seen={};
  seen[key(sx,sz)]=open[0];
  var dirs=[[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]],guard=0;
  while(open.length&&guard++<2600){
    var bi=0,i;
    for(i=1;i<open.length;i++)if(open[i].f<open[bi].f)bi=i;
    var cur=open.splice(bi,1)[0];
    if(cur.x===tx&&cur.z===tz){
      var path=[],n=cur;
      while(n&&!(n.x===sx&&n.z===sz)){path.unshift({gx:n.x,gz:n.z});n=n.p;}
      return path;
    }
    for(var d=0;d<8;d++){
      var nx=cur.x+dirs[d][0],nz=cur.z+dirs[d][1],diag=d>=4;
      if(!passable(nx,nz,allowObj))continue;
      if(diag&&(!passable(cur.x+dirs[d][0],cur.z,allowObj)||!passable(cur.x,cur.z+dirs[d][1],allowObj)))continue;
      var g=cur.g+(diag?1.414:1),k=key(nx,nz);
      if(seen[k]&&seen[k].g<=g)continue;
      var node={x:nx,z:nz,g:g,f:g+Math.hypot(tx-nx,tz-nz),p:cur};
      seen[k]=node;open.push(node);
    }
  }
  return null;
}
export function adjacentTiles(obj){
  var out=[];
  [[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]].forEach(function(d){
    var gx=obj.gx+d[0],gz=obj.gz+d[1];
    if(passable(gx,gz))out.push({gx:gx,gz:gz});
  });
  return out;
}
export function findPathAny(sx,sz,targets,allowObj){
  var goal={};
  targets.forEach(function(t){goal[key(t.gx,t.gz)]=true;});
  if(goal[key(sx,sz)])return[];
  function heur(x,z){
    var m=1e9;
    targets.forEach(function(t){m=Math.min(m,Math.hypot(t.gx-x,t.gz-z));});
    return m;
  }
  var open=[{x:sx,z:sz,g:0,f:heur(sx,sz),p:null}],seen={};
  seen[key(sx,sz)]=open[0];
  var dirs=[[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]],guard=0;
  while(open.length&&guard++<2600){
    var bi=0,i;
    for(i=1;i<open.length;i++)if(open[i].f<open[bi].f)bi=i;
    var cur=open.splice(bi,1)[0];
    if(goal[key(cur.x,cur.z)]){
      var path=[],n=cur;
      while(n&&!(n.x===sx&&n.z===sz)){path.unshift({gx:n.x,gz:n.z});n=n.p;}
      return path;
    }
    for(var d=0;d<8;d++){
      var nx=cur.x+dirs[d][0],nz=cur.z+dirs[d][1],diag=d>=4;
      if(!passable(nx,nz,allowObj))continue;
      if(diag&&(!passable(cur.x+dirs[d][0],cur.z,allowObj)||!passable(cur.x,cur.z+dirs[d][1],allowObj)))continue;
      var g=cur.g+(diag?1.414:1),k=key(nx,nz);
      if(seen[k]&&seen[k].g<=g)continue;
      var node={x:nx,z:nz,g:g,f:g+heur(nx,nz),p:cur};
      seen[k]=node;open.push(node);
    }
  }
  return null;
}
export function reservedTiles(except){
  var out={};
  colonists.forEach(function(o){
    if(o!==except&&o.destTile&&o.state!=='sleep')
      out[key(o.destTile.gx,o.destTile.gz)]=true;
  });
  return out;
}
export function pathToObject(c,obj){
  var adj=adjacentTiles(obj);
  if(!adj.length)return null;
  var res=reservedTiles(c);
  var free=adj.filter(function(t){return!res[key(t.gx,t.gz)];});
  return findPathAny(c.gx,c.gz,free.length?free:adj);
}

/* particles: one capped shader point system per effect family.
   Per-particle size/alpha/angle so smoke, dust, embers, pollen,
   fireflies and leaves all fade smoothly instead of popping. */
