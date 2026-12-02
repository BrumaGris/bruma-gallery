const smooth = (t) => t * t * (3 - 2 * t);
const entrance = (t) => t + t ** 3.5 * (1 - t);

export const exhibitMotion = {
  duration: 1400,
  playbackRate: 2.15,
  clearance: 4,
  outgoing: { start: 0, duration: 1200, scale: 0.85, opacity: 0, easing: smooth },
  incoming: { start: 180, duration: 1220, easing: entrance },
  text: { start: 390, duration: 870, swapAt: 0.5 },
};
