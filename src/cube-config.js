const common = { easing: 'sine', retreat: 0, fit: true, scrambleStart: 14,
  scrambleDuration: 570, counterAt: 50, perspective: 1.65 };
const era = { ...common, scope: 'era', duration: 1110, darkness: 12, space: '#d2d2d2' };
const exhibit = { ...common, scope: 'exhibit', duration: 900, darkness: 6, space: '#f5f5f5' };

export const cubeTransitions = {
  promptToControl: { ...era, axis: 'y', direction: 1 },
  controlExhibits: { ...exhibit, axis: 'y', direction: 1 },
  controlToPrecision: { ...era, axis: 'x', direction: 1, perspective: 1.15 },
  precisionExhibits: { ...exhibit, axis: 'x', direction: 1 },
  precisionToProduct: { ...era, axis: 'y', direction: -1 },
};
