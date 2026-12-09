export const models = {
  flat: 'Flat',
  cylinder: 'Cylindrical',
  sphere: 'Spherical',
  barrel: 'Barrel',
  pincushion: 'Pincushion',
  saddle: 'Saddle',
  wave: 'Elastic Wave',
  custom: 'Custom',
};

export const easings = {
  sine: (t) => 0.5 - Math.cos(Math.PI * t) / 2,
  smooth: (t) => t * t * (3 - 2 * t),
  linear: (t) => t,
};

export const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
const lerp = (a, b, t) => a + (b - a) * t;
const tau = Math.PI * 2;

// Coordinates run from -1 to 1 from the centre to the screen edges.
export function project(x, y, settings, progress, motion) {
  const { model, strength, horizontal, vertical, radius, depth, perspective, phase } = settings;
  const amount = strength * progress;
  if (model === 'flat' || (!amount && !motion)) return [x, y];
  const h = horizontal * depth;
  const v = vertical * depth;
  const p = 0.65 + perspective * 0.5;
  const r = Math.hypot(x, y) / radius;
  const falloff = Math.exp(-r * r * 0.8);
  const optical = 1 - falloff;
  let dx = x;
  let dy = y;

  switch (model) {
    case 'cylinder': {
      const pitch = h * 2 / radius + 0.001;
      dx = Math.atan(x * pitch) / pitch;
      dy = y * (1 + 0.3 * p * v * (1 - Math.cos(x * h * 2)));
      break;
    }
    case 'sphere': {
      const radiusOnPlane = Math.hypot(x * h, y * v) / radius;
      const k = 1 / Math.sqrt(1 + radiusOnPlane ** 2 * 1.8 * p);
      dx = x * k;
      dy = y * k;
      break;
    }
    case 'barrel':
      dx = x * (1 + 0.64 * h * p * optical);
      dy = y * (1 + 0.64 * v * p * optical);
      break;
    case 'pincushion':
      dx = x * (1 - 0.54 * h * p * optical);
      dy = y * (1 - 0.54 * v * p * optical);
      break;
    case 'saddle':
      dx = x * (1 - h * 0.49 * p * Math.tanh(y ** 2 / radius));
      dy = y * (1 + v * 0.7 * p * Math.tanh(x ** 2 / radius));
      break;
    case 'wave': {
      const t = phase * tau;
      const a = 1.35 / radius;
      dx = x + h * p * (0.32 * Math.sin(y * a + t) - 0.22 * x * Math.cos(y * a));
      dy = y + v * p * (0.43 * Math.sin(x * a + t) - 0.18 * y * Math.cos(x * a));
      break;
    }
    case 'custom':
      dx = x * (1 - h * 0.48 * p * falloff) + h * 0.21 * y * falloff;
      dy = y * (1 - v * 0.48 * p * falloff) + v * 0.21 * x * falloff;
      break;
    default:
      break;
  }
  const drag = motion * (0.24 * falloff + 0.1 * y * y);
  const bend = Math.abs(motion) * y * falloff * 0.22;
  return [lerp(x, dx, amount) + drag, lerp(y, dy, amount) + bend];
}

export function createMesh(columns = 48, rows = 32) {
  const points = new Float32Array((columns + 1) * (rows + 1) * 4);
  const indices = new Uint16Array(columns * rows * 6);
  const stride = columns + 1;
  for (let y = 0; y <= rows; y++) {
    for (let x = 0; x <= columns; x++) {
      const vertex = (y * stride + x) * 4;
      points[vertex] = x / columns * 2 - 1;
      points[vertex + 1] = y / rows * 2 - 1;
      if (x === columns || y === rows) continue;
      const a = y * stride + x;
      indices.set([a, a + 1, a + stride, a + 1, a + stride + 1, a + stride], (y * columns + x) * 6);
    }
  }

  function safeWeight() {
    let maxSquaredSlope = 0;
    for (let i = 0; i < indices.length; i += 3) {
      const a = indices[i] * 4 + 2;
      const b = indices[i + 1] * 4 + 2;
      const c = indices[i + 2] * 4 + 2;
      const left = i % 6 === 0;
      const dx = (points[b] - points[left ? a : c]) * columns / 2 - 1;
      const dy = (points[b + 1] - points[(left ? a : c) + 1]) * columns / 2;
      const ex = (points[left ? c : b] - points[a]) * rows / 2;
      const ey = (points[(left ? c : b) + 1] - points[a + 1]) * rows / 2 - 1;
      maxSquaredSlope = Math.max(maxSquaredSlope, dx * dx + dy * dy + ex * ex + ey * ey);
    }
    // Keep the displacement gradient below one on both halves of each cell.
    // This gives an injective surface even when lens and motion are both at their limits.
    return Math.min(1, 0.94 / Math.sqrt(maxSquaredSlope));
  }

  // Sampling positions move every frame; the lens profile changes only with its controls.
  const profile = new Float64Array(points.length);
  const opticalSettings = ['model', 'horizontal', 'vertical', 'depth', 'radius', 'perspective', 'phase'];
  let previousProfile;
  function prepareProfile(settings) {
    if (previousProfile && opticalSettings.every(key => previousProfile[key] === settings[key])) return;
    previousProfile = { ...settings, strength: 1 };
    for (let i = 0; i < points.length; i += 4) {
      const x = points[i];
      const y = points[i + 1];
      const [dx, dy] = project(x, y, previousProfile, 1, 0);
      const r = Math.hypot(x, y) / settings.radius;
      const falloff = Math.exp(-r * r * 0.8);
      profile[i] = dx - x;
      profile[i + 1] = dy - y;
      profile[i + 2] = 0.24 * falloff + 0.1 * y * y;
      profile[i + 3] = y * falloff * 0.22;
    }
  }

  function update(width, height, shape, settings, progress, motion, offset, panX = 0, panY = 0) {
    prepareProfile(settings);
    const amount = settings.strength * progress;
    const drag = settings.model === 'flat' ? 0 : motion;
    const bend = Math.abs(drag);
    const halfWidth = width / settings.size / 2;
    const halfHeight = height / settings.size / 2;
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (let i = 0; i < points.length; i += 4) {
      const u = points[i];
      const v = points[i + 1];
      points[i + 2] = u + profile[i] * amount + drag * profile[i + 2];
      points[i + 3] = v + profile[i + 1] * amount + bend * profile[i + 3];
    }
    const weight = settings.model !== 'flat' && (progress || motion) ? safeWeight() : 1;
    for (let i = 0; i < points.length; i += 4) {
      const u = points[i + 2] = lerp(points[i], points[i + 2], weight) * halfWidth;
      const v = points[i + 3] = lerp(points[i + 1], points[i + 3], weight) * halfHeight;
      minX = Math.min(minX, u);
      maxX = Math.max(maxX, u);
      minY = Math.min(minY, v);
      maxY = Math.max(maxY, v);
    }
    const horizontalFit = Math.min(1, shape.columns / (maxX - minX || 1));
    minX *= horizontalFit;
    maxX *= horizontalFit;
    // Pan the sampling position of the whole field, independently of lens deformation.
    const inset = lerp(-minX, Math.max(-minX, shape.columns - maxX), clamp(offset, 0, 1)) + panX / settings.size;
    const centreY = shape.rows / 2 + panY / settings.size;
    for (let i = 0; i < points.length; i += 4) {
      points[i + 2] = points[i + 2] * horizontalFit + inset;
      points[i + 3] += centreY;
    }
    return {
      firstColumn: Math.max(0, Math.floor(minX + inset)),
      lastColumn: Math.min(shape.columns - 1, Math.ceil(maxX + inset) - 1),
      firstRow: Math.max(0, Math.floor(minY + centreY)),
      lastRow: Math.min(shape.rows - 1, Math.ceil(maxY + centreY) - 1),
    };
  }

  // Match the exact diagonal and barycentric interpolation used by the GPU.
  function pick(u, v) {
    const x = clamp(u * columns, 0, columns - 0.00001);
    const y = clamp(v * rows, 0, rows - 0.00001);
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const fx = x - ix;
    const fy = y - iy;
    const a = (iy * stride + ix) * 4 + 2;
    const b = a + 4;
    const c = a + stride * 4;
    const d = c + 4;
    function axis(i) {
      if (fx + fy <= 1) return points[a + i] * (1 - fx - fy) + points[b + i] * fx + points[c + i] * fy;
      return points[b + i] * (1 - fy) + points[c + i] * (1 - fx) + points[d + i] * (fx + fy - 1);
    }
    return [Math.floor(axis(0)), Math.floor(axis(1))];
  }
  // Invert the rendered triangles to place a screen element on a field coordinate.
  function position(u, v) {
    let nearest;
    let best = Infinity;
    for (let i = 0; i < indices.length; i += 3) {
      const a = indices[i] * 4;
      const b = indices[i + 1] * 4;
      const c = indices[i + 2] * 4;
      const ax = points[a + 2];
      const ay = points[a + 3];
      const bx = points[b + 2] - ax;
      const by = points[b + 3] - ay;
      const cx = points[c + 2] - ax;
      const cy = points[c + 3] - ay;
      const area = bx * cy - by * cx;
      if (!area) continue;
      const s = ((u - ax) * cy - (v - ay) * cx) / area;
      const t = (bx * (v - ay) - by * (u - ax)) / area;
      const distance = Math.max(0, -s, -t, s + t - 1);
      if (distance >= best) continue;
      best = distance;
      const origin = 1 - s - t;
      nearest = [
        (1 + origin * points[a] + s * points[b] + t * points[c]) / 2,
        (1 + origin * points[a + 1] + s * points[b + 1] + t * points[c + 1]) / 2,
      ];
      if (distance === 0) break;
    }
    return nearest;
  }
  return { points, indices, update, pick, position };
}

// Keep the full phase duration while ramping the front speed at both ends.
export function propagationEase(progress) {
  const ramp = 0.16;
  const distance = Math.min(progress, 1 - progress);
  const value = (distance < ramp ? distance ** 2 / (2 * ramp) : distance - ramp / 2) / (1 - ramp);
  return progress <= 0.5 ? value : 1 - value;
}

function palettePenalties(images) {
  const size = images.length;
  const penalties = new Uint8Array(size * size);
  for (let i = 0; i < size; i++) {
    const a = images[i].palette;
    if (!a) continue;
    for (let j = 0; j < i; j++) {
      const b = images[j].palette;
      if (!b) continue;
      const distance = Math.abs(a[0] - b[0]) + 2 * (Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]));
      const penalty = Math.max(0, 14 - distance);
      penalties[i * size + j] = penalties[j * size + i] = penalty;
    }
  }
  return penalties;
}

export function makeLayout(columns, rows, images, seed) {
  const cells = new Uint16Array(columns * rows);
  if (!images.length) return { columns, rows, cells };
  const radius = 6;
  const counts = new Uint16Array(images.length);
  const repetitions = new Map();
  const repetitionOf = images.map(({ duplicateGroup }, index) => {
    const key = duplicateGroup ?? index;
    if (!repetitions.has(key)) repetitions.set(key, repetitions.size);
    return repetitions.get(key);
  });
  const distances = new Uint8Array(repetitions.size);
  // Separate related photographs even when they are different files.
  const series = new Map();
  const groupOf = images.map(({ series: name }) => {
    if (!name) return -1;
    if (!series.has(name)) series.set(name, series.size);
    return series.get(name);
  });
  const seriesRadius = 3;
  const seriesDistances = new Uint8Array(series.size);
  const penalties = palettePenalties(images);
  const neighbours = [];
  const choices = [];
  let state = seed | 0;
  function random() {
    state = Math.imul(1664525, state) + 1013904223 | 0;
    return (state >>> 0) / 4294967296;
  }
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < columns; x++) {
      distances.fill(radius + 1);
      seriesDistances.fill(seriesRadius + 1);
      neighbours.length = 0;
      for (let row = Math.max(0, y - radius); row <= y; row++) {
        const last = row === y ? x - 1 : Math.min(columns - 1, x + radius);
        for (let column = Math.max(0, x - radius); column <= last; column++) {
          const index = cells[row * columns + column];
          const distance = Math.max(y - row, Math.abs(x - column));
          const repetition = repetitionOf[index];
          distances[repetition] = Math.min(distances[repetition], distance);
          if (distance === 1) neighbours.push(index);
          const group = groupOf[index];
          if (group >= 0 && distance < seriesDistances[group]) seriesDistances[group] = distance;
        }
      }

      // Spread duplicates and series first, then vary the colours between adjacent cells.
      choices.length = 0;
      let furthest = 0;
      let bestSeriesDistance = 0;
      let leastUsed = Infinity;
      let bestPalettePenalty = Infinity;
      for (let index = 0; index < images.length; index++) {
        const distance = distances[repetitionOf[index]];
        const used = counts[index];
        const group = groupOf[index];
        const gap = group < 0 ? seriesRadius + 1 : seriesDistances[group];
        if (distance < furthest) continue;
        if (distance === furthest && (gap < bestSeriesDistance || (gap === bestSeriesDistance && used > leastUsed))) continue;
        const penalty = neighbours.reduce((sum, neighbour) => sum + penalties[index * images.length + neighbour], 0);
        const betterSpacing = distance !== furthest || gap !== bestSeriesDistance || used !== leastUsed;
        if (!betterSpacing && penalty > bestPalettePenalty) continue;
        if (betterSpacing || penalty < bestPalettePenalty) choices.length = 0;
        bestSeriesDistance = gap;
        furthest = distance;
        leastUsed = used;
        bestPalettePenalty = penalty;
        choices.push(index);
      }
      const selected = choices[Math.floor(random() * choices.length)];
      cells[y * columns + x] = selected;
      counts[selected]++;
    }
  }
  return { columns, rows, cells };
}
