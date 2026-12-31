/* Resource stockpile queries (RES itself lives in core/World.js). */
import { RES } from '../core/World.js';

export function canAfford(cost){for(var k in cost)if(RES[k]<cost[k])return false;return true;}
export function costText(cost){
  var names={wood:'木',stone:'石',food:'食'},out=[];
  for(var k in cost)out.push(names[k]+' '+cost[k]);
  return out.join(' · ');
}
