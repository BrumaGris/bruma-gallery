const smooth = (t) => t * t * (3 - 2 * t);
const entrance = (t) => t + t ** 4 * (1 - t);
const exit = (t) => 1 - entrance(1 - t);
const sineInOut = (t) => (1 - Math.cos(Math.PI * t)) / 2;
const referenceRate = 1.4;
const referenceMove = 1450 / referenceRate;

export const eraMotion = {
  duration: 1800,
  clearance: 4,
  title: { start: 0, duration: referenceMove, stagger: 110 / referenceRate, from: 0, to: -1, easing: exit },
  cube: { start: 180, duration: 1350, from: 0, to: -1, scaleFrom: 1, scaleTo: 1.2, easing: smooth },
  header: { start: 740 / referenceRate, duration: referenceMove, from: 1, to: 0, easing: sineInOut },
  exhibit: { start: 850 / referenceRate, duration: referenceMove, from: 1, to: 0, easing: sineInOut },
  counter: { start: 960 / referenceRate, duration: referenceMove, from: 1, to: 0, easing: sineInOut },
  video: { start: 1070 / referenceRate, duration: referenceMove, from: 1, to: 0, easing: sineInOut },
  scramble: {
    dream: { start: 450, duration: 750 },
    // Keep the V4.2 start times when the spatial easing changes.
    header: { start: 928.7, duration: 750 },
    exhibit: { start: 1007.3, duration: 750 },
    counter: { start: 1085.8, duration: 750 },
  },
};

export function eraPhase(time, { start, duration, easing }) {
  return easing(Math.min(1, Math.max(0, (time - start) / duration)));
}
