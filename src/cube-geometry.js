export const mix = (from, to, p) => from + (to - from) * p;

export function interpolateArea(a, b, p) {
  return {
    x: mix(a.x, b.x, p), y: mix(a.y, b.y, p),
    width: mix(a.width, b.width, p), height: mix(a.height, b.height, p),
  };
}

// By symmetry both halves of a quarter turn have the same fitting constraints.
function fittedDepth(progress, radius, distance) {
  const phase = Math.min(progress, 1 - progress);
  if (phase === 0) return 0;
  const angle = phase * Math.PI / 2;
  const sin = Math.sin(angle);
  const cos = Math.cos(angle);
  const nearEdge = radius * (sin + cos - 1);

  // Once the common edge is level with the screen, the outer corners need
  // at most d*(cos(a)-1) + (d-2r)*sin(a) more depth on this half-turn.
  const across = distance - 2 * radius;
  if (across <= 0) return nearEdge;
  const peakAngle = Math.atan2(across, distance);
  const peak = across ** 2 / (Math.hypot(distance, across) + distance);
  if (angle >= peakAngle) return nearEdge + peak;

  // Approach the maximum from above the minimum constraint. The remaining
  // gap to the peak vanishes cubically, giving a C2 join to the plateau.
  const minimum = across * sin - 2 * distance * Math.sin(angle / 2) ** 2;
  const clearance = mix(minimum, peak, (angle / peakAngle) ** 3);
  return nearEdge + clearance;
}

export function projectCube(width, height, progress, { axis, direction, perspective, retreat, fit }) {
  const aroundY = axis === 'y';
  const halfWidth = width / 2;
  const halfHeight = height / 2;
  const radius = aroundY ? halfWidth : halfHeight;
  const distance = Math.max(width, height) * perspective;
  const signedQuarter = (aroundY ? -1 : 1) * direction;
  const angle = signedQuarter * 90 * progress;
  const angles = [angle, angle - signedQuarter * 90];
  const corners = [];

  for (const degrees of angles) {
    const radians = degrees * Math.PI / 180;
    const sin = Math.sin(radians);
    const cos = Math.cos(radians);
    for (const u of [-1, 1]) {
      for (const v of [-1, 1]) {
        const x = aroundY ? u * halfWidth * cos + radius * sin : u * halfWidth;
        const y = aroundY ? v * halfHeight : v * halfHeight * cos - radius * sin;
        const z = (aroundY ? -u * halfWidth : v * halfHeight) * sin + radius * cos - radius;
        corners.push({ x, y, z });
      }
    }
  }

  // Additional retreat is independent of the fitting constraint.
  const extra = Math.max(width, height) * retreat / 100 * Math.sin(Math.min(progress, 1 - progress) * Math.PI);
  const pullback = (fit ? fittedDepth(progress, radius, distance) : 0) + extra;
  // In cube-centered coordinates each outward face plane is n · point = radius.
  // The camera is on +Z, so n · camera only needs the rotated normal's Z component.
  const cameraZ = distance + radius + pullback;
  const visibleFaces = angles.map((degrees) => cameraZ * Math.cos(degrees * Math.PI / 180) > radius);
  return { angles, angle, corners, distance, radius, pullback, visibleFaces };
}

export function projectionBounds({ corners, distance, pullback }) {
  let left = Infinity;
  let right = -Infinity;
  let top = Infinity;
  let bottom = -Infinity;
  for (const { x, y, z } of corners) {
    const scale = distance / (distance - z + pullback);
    left = Math.min(left, x * scale);
    right = Math.max(right, x * scale);
    top = Math.min(top, y * scale);
    bottom = Math.max(bottom, y * scale);
  }
  return { width: right - left, height: bottom - top };
}

export function faceTransform(box, area, config, projection, face) {
  const dx = area.x + area.width / 2 - (box.x + box.width / 2);
  const dy = area.y + area.height / 2 - (box.y + box.height / 2);
  const axis = config.axis === 'y' ? 'Y' : 'X';
  const scale = area.width / box.width;
  const rotate = `rotate${axis}(${projection.angles[face]}deg)`;
  // Both faces use the same camera and center. The screen-space translation
  // puts their CSS transform origins at that common center before projection.
  return `translate(${dx}px,${dy}px) perspective(${projection.distance}px) translateZ(${-projection.radius - projection.pullback}px) ${rotate} translateZ(${projection.radius}px) scale(${scale})`;
}
