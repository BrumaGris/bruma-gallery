import { approvedMotion } from '../src/exhibition-motion.js';
export { deviceProfile, footerTiming } from '../src/exhibition-motion.js';
import { cubeTransitions as cube } from '../src/cube-config.js';

const response = await fetch('/motion-field/approved-preset.json');
if (!response.ok) throw Error('Gallery preset unavailable');
const approved = await response.json();

export const profiles = ['Desktop', 'Tablet Landscape', 'Tablet Portrait', 'Mobile'];
const number = (key, label, base, min, max, step, unit='') => ({ key,label,base,min,max,step,unit });
const timing = (key,label,base) => number(key,label,base,40,2500,1,'ms');
const choice = (key,label,base,options) => ({key,label,base,options});
const multiplier = (key,label) => number(key,label,1,0.5,3,0.01,'×');
export const edges = [
  [0,'PROMPT → CONTROL',cube.promptToControl],
  [1,'ControlNet → Inpainting',cube.controlExhibits],
  [2,'Inpainting → Outpainting',cube.controlExhibits],
  [5,'CONTROL → PRECISION',cube.controlToPrecision],
  [6,'Typography → Style Reference',cube.precisionExhibits],
  [7,'Style Reference → Character Reference',cube.precisionExhibits],
  [8,'PRECISION → PRODUCT',cube.precisionToProduct],
];
const s = approved.settings;
export const groups = {
  cube: edges.map(([i,name,c])=>({...multiplier('edge'+i,name),ms:c.duration})),
  scroll: [
    number('wheel','Wheel Sensitivity',s.sensitivity,0.1,4,0.01),
    number('touch','Touch Sensitivity',s.sensitivity,0.1,4,0.01),
    number('damping','Damping',s.damping,0,1,0.01),
    number('maxVelocity','Maximum speed',s.maxVelocity,200,6000,1,'px/s'),
    number('inertia','Inertia',s.inertia,0,1,0.01),
    number('drift','Auto Drift Speed',0.24,0,1,0.01,'cells/s'),
  ],
  footer: [
    multiplier('duration','Duration multiplier'),
    timing('lens','Lens release',550),timing('fold','Grid fold',980),
    number('eye','Eye reveal',52,10,500,1,'ms'),timing('cards','Photo spread',520),
    timing('text','Typography',310),number('overlap','Phase overlap',1,0,1.5,0.01,'×'),
    choice('lensEase','Lens easing','sine',['sine','smooth','linear']),
    choice('foldEase','Fold easing','propagation',['propagation','sine','smooth','linear']),
    choice('cardsEase','Spread easing','sine',['sine','smooth','linear']),
  ],
};
export const initial = (profile,spec) => approvedMotion(profile)[spec.key];
export function defaults(profile) {
  return Object.fromEntries(Object.values(groups).flat().map(spec=>[spec.key,initial(profile,spec)]));
}
export function fresh() {
  return {version:1,profiles:Object.fromEntries(profiles.map(p=>[p,defaults(p)]))};
}
export function readPreset(value) {
  if(value?.version!==1) throw Error('Unsupported preset version');
  const result=fresh();
  for(const p of profiles) for(const spec of Object.values(groups).flat()){
    const n=value.profiles?.[p]?.[spec.key];
    if(spec.options ? !spec.options.includes(n) : !Number.isFinite(n)||n<spec.min||n>spec.max)
      throw Error(p+' / '+spec.label);
    result.profiles[p][spec.key]=n;
  }
  return result;
}
