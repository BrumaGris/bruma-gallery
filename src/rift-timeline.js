export function ease(progress, easing) {
  if (easing === 'sine') return (1 - Math.cos(Math.PI * progress)) / 2;
  if (easing === 'cubic') return progress < 0.5 ? 4 * progress ** 3 : 1 - (-2 * progress + 2) ** 3 / 2;
  return progress;
}

export function createSequence(settings) {
  const { opening, closing, holdDuration } = settings;
  return {
    opening: { duration: opening.duration, easing: opening.easing },
    closing: { duration: closing.duration, easing: closing.easing },
    hold: holdDuration,
    closeAt: opening.duration + holdDuration,
    duration: opening.duration + holdDuration + closing.duration,
  };
}

export function sampleSequence(sequence, time) {
  if (time <= sequence.opening.duration) {
    return { phase: 'opening', progress: time / sequence.opening.duration };
  }
  if (time < sequence.closeAt) return { phase: 'opening', progress: 1 };
  return { phase: 'closing', progress: (time - sequence.closeAt) / sequence.closing.duration };
}

// Preserve the outer half of each easing. A Hermite segment carries its midpoint
// tangent through to the shared physical velocity at the join.
function approachJoin(progress, easing, tangent) {
  if (progress <= 0.5) return ease(progress, easing);
  const midpointTangent = easing === 'cubic' ? 3 : easing === 'sine' ? Math.PI / 2 : 1;
  const t = 2 * progress - 1;
  const t2 = t * t;
  const t3 = t2 * t;
  return 0.5 + 0.5 * (3 * t2 - 2 * t3
    + midpointTangent * (t3 - 2 * t2 + t) + tangent * (t3 - t2));
}

export function joinedProgress(phase, progress, sequence, openingDistance, closingDistance) {
  const opening = phase === 'opening';
  const timing = sequence[phase];
  const distance = opening ? openingDistance : closingDistance;
  const velocity = 0.75 * Math.min(openingDistance / sequence.opening.duration,
    closingDistance / sequence.closing.duration);
  const tangent = distance > 0 ? velocity * timing.duration / distance : 0;
  return opening ? approachJoin(progress, timing.easing, tangent)
    : 1 - approachJoin(1 - progress, timing.easing, tangent);
}
