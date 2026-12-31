/* Content registry: every buildable / harvestable thing is defined
   here once. Build menu, info panel, job system and AI read these
   definitions (via the derived lookup maps below).
   Adding a building/resource = add one entry here + a model factory
   in rendering/EntityRenderer.js (MODEL_FACTORIES). No other file
   should hard-code per-type numbers. */
export const BUILDINGS = {
  wall:     { name: '原木墙', cost: { wood: 5 },            workT: 3.5,
              demolishT: 2.5, refund: { wood: 2 },            blobR: 0.62, markY: 2.15,
              factory: 'makeWall' },
  bed:      { name: '简易床', cost: { wood: 8 },            workT: 5,
              demolishT: 3,   refund: { wood: 4 },            blobR: 0.78, markY: 1.25,
              factory: 'makeBed', footprint: [[0, 0], [0, 1]] },
  campfire: { name: '篝火',   cost: { stone: 5, wood: 3 },  workT: 4,
              demolishT: 2.5, refund: { stone: 2, wood: 1 },  blobR: 0.66, markY: 1.45,
              factory: 'makeCampfire' },
};

export const RESOURCE_TYPES = {
  tree:  { name: '松树',   yield: { wood: 12 },  workT: 4.5, markVerb: '砍伐',
           blobR: 0.95, markY: 4.9,  factory: 'makeTree' },
  rock:  { name: '岩石',   yield: { stone: 10 }, workT: 5,   markVerb: '开采',
           blobR: 0.62, markY: 1.35, factory: 'makeRock' },
  berry: { name: '浆果丛', yield: { food: 8 },   workT: 3,   markVerb: '采摘',
           blobR: 0.62, markY: 1.3,  factory: 'makeBerry' },
};

/* item/resource kinds that flow through RES */
export const ITEMS = {
  wood:  { name: '木材' },
  stone: { name: '石材' },
  food:  { name: '食物' },
};

export const BUILDABLE = Object.keys(BUILDINGS);
export const HARVESTABLE = Object.keys(RESOURCE_TYPES);
export const CLEAR_T = 1.4;   /* seconds to clear a resource with no yield */

/* ---- derived lookup maps (kept for the many call sites) ---- */
function derive(registry, field){
  const out = {};
  for(const k in registry) if(registry[k][field] != null) out[k] = registry[k][field];
  return out;
}
export const COSTS     = derive(BUILDINGS, 'cost');
export const NAMES     = derive(BUILDINGS, 'name');
export const DEMOLISH_T = derive(BUILDINGS, 'demolishT');
export const REFUND    = derive(BUILDINGS, 'refund');
export const YIELD     = derive(RESOURCE_TYPES, 'yield');
export const MARKVERB  = derive(RESOURCE_TYPES, 'markVerb');
export const RESNAME   = derive(RESOURCE_TYPES, 'name');
export const WORKT     = Object.assign(derive(RESOURCE_TYPES, 'workT'), derive(BUILDINGS, 'workT'));
export const BLOB_R    = Object.assign(derive(RESOURCE_TYPES, 'blobR'), derive(BUILDINGS, 'blobR'));
export const MARK_Y    = Object.assign(derive(RESOURCE_TYPES, 'markY'), derive(BUILDINGS, 'markY'));
