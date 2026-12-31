import { H, W, pickMeshes } from '../core/World.js';

export function key(x,z){return x+','+z;}
export function tileToWorld(gx,gz){return{x:gx-W/2+0.5,z:gz-H/2+0.5};}
export function worldToTile(x,z){return{gx:Math.floor(x+W/2),gz:Math.floor(z+H/2)};}

export function registerPick(group,ref){
  group.traverse(function(o){if(o.isMesh&&!o.userData.noPick){o.userData.ref=ref;pickMeshes.push(o);}});
}
export function unregisterPick(group){
  group.traverse(function(o){var i=pickMeshes.indexOf(o);if(i>=0)pickMeshes.splice(i,1);});
}
