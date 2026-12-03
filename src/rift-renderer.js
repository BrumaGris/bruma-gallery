function noise(column, seed) {
  let value = Math.imul(column + 1, 0x9e3779b1) ^ seed;
  value = Math.imul(value ^ (value >>> 16), 0x7feb352d);
  value = Math.imul(value ^ (value >>> 15), 0x846ca68b);
  return ((value ^ (value >>> 16)) >>> 0) / 0x100000000;
}

const clamp = (value) => Math.min(1, Math.max(0, value));
const smooth = (value) => value * value * (3 - 2 * value);
const mix = (a, b, weight) => a + (b - a) * weight;

function fragmentNoise(column, row, progress, seed) {
  const x = column / 2.4;
  const t = progress * 2;
  const left = Math.floor(x);
  const earlier = Math.floor(t);
  const across = smooth(x - left);
  const between = smooth(t - earlier);
  const sample = (time) => {
    const timeSeed = seed ^ Math.imul(time + 1, 0x85ebca6b) ^ Math.imul(row + 1, 0x6a09e667);
    return mix(noise(left, timeSeed), noise(left + 1, timeSeed), across);
  };
  return 2 * mix(sample(earlier), sample(earlier + 1), between) - 1;
}

function fragmentSpread(options) {
  return 3.2 * options.fragmentation / 100;
}

function columnOffset(column, { depth, randomness, seed }) {
  return (noise(column, seed) - 0.5) * (randomness / 100) * depth;
}

function continuousBounds(width, height, size, phase, options) {
  const opening = phase === 'opening';
  const rows = Math.ceil(height / size);
  const spread = fragmentSpread(options);
  const clearance = options.depth * options.randomness / 200 + spread;
  let extreme = opening ? -Infinity : Infinity;
  for (let column = 0; column < Math.ceil(width / size); column += 1) {
    const offset = columnOffset(column, options);
    extreme = opening ? Math.max(extreme, offset) : Math.min(extreme, offset);
  }
  // At the join, the last coarse cell reaches the viewport edge. The two
  // edges belong to opposite sides of the viewport, with a sharp frame between.
  return opening
    ? { from: (rows + clearance) * size, to: (-options.depth - spread - extreme) * size - 0.001 }
    : { from: (rows + options.depth + spread - extreme) * size + 0.001, to: -clearance * size };
}

export function createRiftRenderer(canvas, video) {
  const context = canvas.getContext('2d');
  const samples = document.createElement('canvas');
  const sampleContext = samples.getContext('2d');

  function draw(phase, progress, options, { linear = progress, continuous } = {}) {
    const { pixelSize, depth, randomness, seed, counterMotion } = options;
    const fullscreen = phase === 'opening' ? progress === 1 : progress === 0;
    const gallery = phase === 'opening' ? progress === 0 : progress === 1;
    video.toggleAttribute('data-fullscreen', fullscreen && !continuous);
    canvas.hidden = gallery || (fullscreen && !continuous);
    if (canvas.hidden || video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) return;

    // Work on integer backing-store coordinates so cell and core edges share the same pixels.
    const ratio = Math.min(devicePixelRatio, 2);
    const width = Math.round(canvas.clientWidth * ratio);
    const height = Math.round(canvas.clientHeight * ratio);
    if (!width || !height) return;
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }

    const size = Math.max(1, Math.round(pixelSize * ratio));
    const columns = Math.ceil(width / size);
    const rows = Math.ceil(height / size);
    if (samples.width !== columns || samples.height !== rows) {
      samples.width = columns;
      samples.height = rows;
    }
    const scale = Math.max(width / video.videoWidth, height / video.videoHeight);
    const sourceWidth = width / scale;
    const sourceHeight = height / scale;
    const travel = (video.videoHeight - sourceHeight) / 2;
    const opening = phase === 'opening';
    const sizeFor = (settings) => Math.max(1, Math.round(settings.pixelSize * ratio));
    const cropProgress = continuous ? joinedProgress(phase, linear, continuous.timing,
      continuous.opening.counterMotion, continuous.closing.counterMotion) : progress;
    const offset = (opening ? cropProgress - 1 : cropProgress) * counterMotion / 100;
    const sx = (video.videoWidth - sourceWidth) / 2;
    const sy = travel * (1 - offset);
    if (fullscreen) {
      context.clearRect(0, 0, width, height);
      context.imageSmoothingEnabled = true;
      context.drawImage(video, sx, sy, sourceWidth, sourceHeight, 0, 0, width, height);
      return;
    }
    const pixelsWide = Math.floor(width / size);
    const pixelsHigh = Math.floor(height / size);
    const fullWidth = pixelsWide * size / scale;
    const fullHeight = pixelsHigh * size / scale;

    // Sample one color per cell. The partial cells at the viewport edge use their own crop.
    sampleContext.clearRect(0, 0, columns, rows);
    function sample(x, y, sw, sh, dx, dy, dw, dh) {
      if (dw && dh) sampleContext.drawImage(video, x, y, sw, sh, dx, dy, dw, dh);
    }
    sample(sx, sy, fullWidth, fullHeight, 0, 0, pixelsWide, pixelsHigh);
    sample(sx + fullWidth, sy, sourceWidth - fullWidth, fullHeight, pixelsWide, 0, columns - pixelsWide, pixelsHigh);
    sample(sx, sy + fullHeight, fullWidth, sourceHeight - fullHeight, 0, pixelsHigh, pixelsWide, rows - pixelsHigh);
    sample(sx + fullWidth, sy + fullHeight, sourceWidth - fullWidth, sourceHeight - fullHeight,
      pixelsWide, pixelsHigh, columns - pixelsWide, rows - pixelsHigh);

    context.clearRect(0, 0, width, height);
    context.beginPath();
    const roughness = randomness / 100;
    const spread = fragmentSpread(options);
    const margin = (depth * (1 + roughness / 2) + 2 + spread) * size;
    let front = height + margin - (height + 2 * margin) * progress;
    if (continuous) {
      const entry = continuousBounds(width, height, sizeFor(continuous.opening), 'opening', continuous.opening);
      const exit = continuousBounds(width, height, sizeFor(continuous.closing), 'closing', continuous.closing);
      const bounds = opening ? entry : exit;
      front = mix(bounds.from, bounds.to, joinedProgress(phase, linear, continuous.timing,
        entry.from - entry.to, exit.from - exit.to));
    }
    const side = opening ? 1 : -1;
    const opaqueCells = new Path2D();
    const fadingCells = [];

    for (let column = 0; column < columns; column += 1) {
      const x = column * size;
      const localFront = front + columnOffset(column, options) * size;
      // Express the boundary in rows counted from the side being revealed.
      const boundary = (opening ? localFront : -localFront) / size;
      const first = Math.floor(boundary - spread);
      const innerEdge = Math.floor(boundary + spread);
      const core = innerEdge + depth + 1;
      const seam = Math.min(height, Math.max(0, side * (core - (continuous ? 1 : 0)) * size));
      context.rect(x, opening ? seam : 0, size, opening ? height - seam : seam);
      for (let index = first; index < core; index += 1) {
        const row = opening ? index : -index - 1;
        if (row < 0 || row >= rows) continue;
        const signedDistance = index + 0.5 - boundary;
        // Every cell in this band can be occupied independently of the cells above
        // and below it. Shared horizontal noise makes neighboring openings cluster.
        let alpha;
        if (continuous && index === core - 1) alpha = boundary + spread - innerEdge;
        else if (!spread) alpha = clamp(index + 1 - boundary);
        else if (signedDistance >= spread + 0.225) alpha = 1;
        else alpha = smooth(clamp(0.5 + (signedDistance
          + spread * fragmentNoise(column, row, linear, seed)) / 0.45));
        if (alpha === 1) opaqueCells.rect(x, row * size, size, size);
        else if (alpha > 0) fadingCells.push({ column, row, alpha });
      }
    }

    context.save();
    context.clip();
    context.imageSmoothingEnabled = true;
    context.drawImage(video, sx, sy, sourceWidth, sourceHeight, 0, 0, width, height);
    context.restore();

    context.imageSmoothingEnabled = false;
    context.save();
    context.clip(opaqueCells);
    context.drawImage(samples, 0, 0, columns * size, rows * size);
    context.restore();
    for (const { column, row, alpha } of fadingCells) {
      context.globalAlpha = alpha;
      const x = column * size;
      const y = row * size;
      context.drawImage(samples, column, row, 1, 1, x, y, Math.min(size, width - x), Math.min(size, height - y));
    }
    context.globalAlpha = 1;
  }

  return draw;
}

import { joinedProgress } from './rift-timeline.js';
