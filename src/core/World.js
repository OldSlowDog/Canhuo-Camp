/* Shared world state: the single source of truth every system reads.
   Collections that get reassigned wholesale (jobs/objects) live on
   `world` so all importers always see the current array; stable
   collections are also exported by name for convenience. */
import { bus } from './EventBus.js';

export { bus };

export const W = 30, H = 30;
export const RES = { wood: 30, stone: 10, food: 18 };
export const state = { tool: 'select', buildType: null, speed: 1, started: false,
  day: 1, hour: 16, selected: null, ghostTile: null, follow: null,
  stats: { marked: 0, built: 0, harvested: 0 } };
export const CAMP = { gx: 15, gz: 15 };

export const world = {
  objects: [],   /* every placed thing: resources, buildings, blueprints */
  jobs: [],      /* queued work for colonists */
};
export const blocked = {}, water = {}, pickMeshes = [], fires = [], dying = [];
export const colonists = [];

/* environment factors shared by lighting/audio/ambient (0..1) */
export const env = { dayF: 0.35, nightF: 0.3, duskF: 0.8 };
/* one wind drives sway, smoke, leaves, dust and cloud shadows */
export const WIND = { x: 0.83, z: 0.36, gust: 0.7, t: 0 };
export const motionScale = (window.matchMedia &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches) ? 0.35 : 1;

/* deterministic RNG: map scatter and colonist traits depend on the
   call sequence, so init order in Game.start() must stay stable */
let seed = 7;
export function rnd(){ seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; }
