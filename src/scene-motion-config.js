const linear = (t) => t;
const sineInOut = (t) => (1 - Math.cos(Math.PI * t)) / 2;
const smoothstep = (t) => t * t * (3 - 2 * t);
const entranceEase = (t) => t + t ** 4 * (1 - t);

// All timings are in milliseconds. Amplitudes are relative to the measured layout.
export const sceneMotion = {
  playbackRate: 1.4,
  eyeScale: { start: 0, duration: 1260, easing: sineInOut, to: 0.5 },
  eyeExit: { start: 0, duration: 1670, easing: smoothstep, amplitude: 1, clearance: 0.03 },
  cubeEntrance: { start: 160, duration: 1830, easing: entranceEase, amplitude: 1, clearance: 0.04, fromScale: 1.2 },
  titleRows: {
    start: 480,
    stagger: 110,
    move: { duration: 1450, easing: entranceEase, entryClearance: 4 },
  },
  directionResponse: 65,
};

export function sceneDuration(rowCount) {
  const { eyeScale, eyeExit, cubeEntrance, titleRows } = sceneMotion;
  return Math.max(
    eyeScale.start + eyeScale.duration,
    eyeExit.start + eyeExit.duration,
    cubeEntrance.start + cubeEntrance.duration,
    titleRows.start + titleRows.stagger * (rowCount - 1)
      + titleRows.move.duration,
  );
}

export function phaseAt(time, { start = 0, duration, easing = linear }) {
  if (time <= start) return 0;
  if (duration <= 0 || time >= start + duration) return 1;
  return easing((time - start) / duration);
}
