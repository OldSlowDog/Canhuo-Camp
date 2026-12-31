/* Sound registry: metadata for every procedural sound.
   prio: 0 UI/warning, 1 placed/complete, 2 work hits, 3 life, 4 ambience detail.
   gap: minimum seconds between repeats of the same kind.
   dur: nominal length (debug markers). work/sim: voice-cap classes.
   The synthesis recipe itself lives in audio/AudioManager.js (sfx());
   adding a sound = entry here + recipe case there. */
export const SFX_DEFS = {
  tap:     { prio: 0, gap: 0.05 },
  select:  { prio: 0, gap: 0.07 },
  mark:    { prio: 0, gap: 0.12, dur: 0.3 },
  unmark:  { prio: 0, gap: 0.12 },
  cancel:  { prio: 0, gap: 0.15 },
  deny:    { prio: 0, gap: 0.25, dur: 0.3 },
  warn:    { prio: 0, gap: 2,    dur: 0.55, sim: true },
  place:   { prio: 1, gap: 0.15, dur: 0.35 },
  done:    { prio: 1, gap: 0.3,  dur: 0.5,  sim: true },
  relight: { prio: 1, gap: 0.3,  dur: 0.7 },
  fuel:    { prio: 1, gap: 0.3,  dur: 0.6 },
  out:     { prio: 1, gap: 0.5,  dur: 0.6,  sim: true },
  chop:    { prio: 2, gap: 0.17, dur: 0.35, work: true, sim: true },
  stone:   { prio: 2, gap: 0.17, dur: 0.3,  work: true, sim: true },
  build:   { prio: 2, gap: 0.18, dur: 0.35, work: true, sim: true },
  berry:   { prio: 3, gap: 0.22, dur: 0.35, work: true, sim: true },
  gain:    { prio: 3, gap: 0.25, dur: 0.5,  sim: true },
  eat:     { prio: 3, gap: 0.4,  dur: 0.4,  sim: true },
  sleep:   { prio: 3, gap: 1,    dur: 0.6,  sim: true },
  wake:    { prio: 3, gap: 0.5,  sim: true },
  bird:    { prio: 4, dur: 0.65 },
  cricket: { prio: 4, dur: 0.35 },
  crackle: { prio: 4, dur: 0.2 },
};

function derive(field, pred){
  const out = {};
  for(const k in SFX_DEFS){
    const v = SFX_DEFS[k][field];
    if(pred ? pred(v) : v != null) out[k] = pred ? 1 : v;
  }
  return out;
}
export const PRIO = derive('prio');
export const SFX_GAP = derive('gap');
export const SFX_DUR = derive('dur');
export const WORK_KINDS = derive('work', v => !!v);
export const SIM_KINDS = derive('sim', v => !!v);
