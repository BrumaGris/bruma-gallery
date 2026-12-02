import { exhibitMotion } from './exhibit-motion-config.js';

const sineInOut = (t) => (1 - Math.cos(Math.PI * t)) / 2;
const compositionDuration = 1800;
const textStagger = 110 / 1.4;
const stacking = {
  start: 1549,
  duration: exhibitMotion.duration,
  playbackRate: exhibitMotion.playbackRate,
  clearance: exhibitMotion.clearance,
  incoming: { ...exhibitMotion.incoming },
  outgoing: { ...exhibitMotion.outgoing },
};

export const interEraMotion = {
  duration: Math.max(compositionDuration, stacking.start + stacking.duration / stacking.playbackRate),
  clearance: 4,
  outgoingText: { start: 0, duration: 1450 / 1.4, stagger: textStagger, easing: sineInOut },
  incomingText: {
    start: 740 / 1.4,
    duration: compositionDuration - 740 / 1.4 - 2 * textStagger,
    stagger: textStagger,
    easing: sineInOut,
  },
  portraitText: {
    stagger: 100, handoff: compositionDuration / 2, finish: compositionDuration,
    mobileCounterStart: 115,
  },
  media: { start: 0, duration: stacking.start, easing: sineInOut },
  stacking,
  scramble: {
    title: { start: 450, duration: 750 },
    header: { start: 928.7, duration: 750 },
    exhibit: { start: 1007.3, duration: 750 },
    counter: { start: 1085.8, duration: 750 },
  },
  scrambleOut: {
    title: { from: 0.44, to: 0.9 },
    detail: { from: 0.26, to: 0.9 },
  },
};
