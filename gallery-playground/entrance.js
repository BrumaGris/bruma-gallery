import markup from 'virtual:bruma-product';
import videoUrl from '../public/videos/Era_05_Slide_01.mp4?url';
import posterUrl from '../public/images/exhibits/Era_05_Slide_01.webp?url';
import { createEraTextTrack } from '../src/era-transition.js';
import '../src/styles/base.css';
import '../src/styles/era-slide.css';
import '../src/styles/product.css';
import { clamp, easings, propagationEase } from './field.js';

const shapes = { diamond: 0, round: 1, square: 2 };
const lerp = (a, b, t) => a + (b - a) * t;
const phase = (time, start, duration) => clamp((time - start) / duration, 0, 1);

function timeline(settings) {
  const mediaStart = settings.phaseA * (1 - settings.overlap);
  const handoffAt = Math.max(settings.phaseA, mediaStart + settings.phaseB);
  const propagationStart = lerp(handoffAt, mediaStart, settings.gridOverlap);
  const propagationDuration = settings.propagationDuration / settings.propagationSpeed;
  const propagationEnd = propagationStart + propagationDuration;
  const lensStart = settings.syncLens ? propagationStart : Math.max(handoffAt, propagationEnd + settings.lensOffset);
  return {
    mediaStart, handoffAt, propagationStart, propagationDuration, lensStart,
    total: Math.max(handoffAt, propagationEnd, lensStart + settings.entranceLensDuration),
  };
}

export function seedGeometry(rect, layout, settings, area, mesh) {
  const side = settings.size;
  const gridTop = (rect.height - layout.rows * side) / 2;
  const first = Math.max(0, Math.ceil(-gridTop / side));
  const last = Math.max(first, Math.min(layout.rows - 1, Math.floor((rect.height - gridTop) / side) - 1));
  const row = Math.round(lerp(first, last, settings.seedRow));
  const lastColumn = Math.min(layout.columns - 1, Math.max(0, Math.floor(rect.width / side) - 1));
  const padding = Math.min(rect.width / 4, Math.max(side * 0.24, rect.width * 0.04));
  const target = clamp(settings.seedColumn * rect.width, padding + side / 2, rect.width - padding - side / 2);
  let column = Math.round(settings.seedColumn * lastColumn);
  let best = Infinity;
  for (let candidate = 0; candidate <= lastColumn; candidate++) {
    const corners = [
      mesh.position(candidate, row), mesh.position(candidate + 1, row),
      mesh.position(candidate, row + 1), mesh.position(candidate + 1, row + 1),
    ].map(([x]) => x * rect.width);
    if (Math.min(...corners) < padding || Math.max(...corners) > rect.width - padding) continue;
    const distance = Math.abs(corners.reduce((sum, x) => sum + x, 0) / 4 - target);
    if (distance >= best) continue;
    best = distance;
    column = candidate;
  }
  const seed = [column, row];
  const distance = (cx, cy) => {
    const dx = Math.abs(cx - column), dy = Math.abs(cy - row);
    if (settings.propagationShape === 'round') return Math.hypot(dx, dy);
    if (settings.propagationShape === 'square') return Math.max(dx, dy);
    return dx + dy;
  };
  const furthest = Math.max(distance(area.firstColumn, area.firstRow), distance(area.lastColumn, area.firstRow),
    distance(area.firstColumn, area.lastRow), distance(area.lastColumn, area.lastRow));
  return { seed, furthest };
}

function mapRectangle([[x0, y0], [x1, y1], [x2, y2], [x3, y3]], width, height) {
  const dx1 = x1 - x2, dx2 = x3 - x2, dx3 = x0 - x1 + x2 - x3;
  const dy1 = y1 - y2, dy2 = y3 - y2, dy3 = y0 - y1 + y2 - y3;
  const divisor = dx1 * dy2 - dx2 * dy1;
  if (!divisor) return 'none';
  const g = (dx3 * dy2 - dx2 * dy3) / divisor;
  const h = (dx1 * dy3 - dx3 * dy1) / divisor;
  return 'matrix3d(' + [
    (x1 - x0 + g * x1) / width, (y1 - y0 + g * y1) / width, 0, g / width,
    (x3 - x0 + h * x3) / height, (y3 - y0 + h * y3) / height, 0, h / height,
    0, 0, 1, 0, x0, y0, 0, 1,
  ].join(',') + ')';
}

export function createEntrance(host, settings, schedule, sync, setPosition, reduced, exhibitionVideo) {
  const parsed = document.createElement('template');
  parsed.innerHTML = markup;
  const section = parsed.content.querySelector('#era-05');
  const scene = document.createElement('div');
  scene.className = 'entrance-product';
  scene.hidden = true;
  section.hidden = false;
  scene.append(section);
  host.append(scene);
  const information = section.querySelector('.era-slide__information');
  const media = section.querySelector('.era-slide__media');
  const video = media.querySelector('video');
  video.querySelector('template').remove();
  video.poster = posterUrl;
  video.defaultMuted = video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  const playVideo = document.createElement('button');
  playVideo.type = 'button';
  playVideo.className = 'entrance-video-play';
  playVideo.textContent = 'Воспроизвести видео';
  playVideo.hidden = true;
  // The full exhibition owns its player. The embedded renderer samples it in place.
  const lifetime = new AbortController();
  const source = exhibitionVideo || video;
  const surface = exhibitionVideo ? document.createElement('canvas') : video;
  if (exhibitionVideo) {
    surface.className = 'entrance-frame';
    video.replaceWith(surface);
  }
  media.append(playVideo);
  const surfaceContext = exhibitionVideo ? surface.getContext('2d', { alpha: false }) : null;
  const text = createEraTextTrack(information, 540);
  let eye, direction = 0, requested, returnFrom, lastText;
  let enabled = false, pendingMeasure = true, departed = false;
  let uploadedTime, frameCallback, currentRenderer;
  let needsVideoFrame = true;

  function requestPlayback() {
    if (!source.paused) return;
    source.play().catch(() => { playVideo.hidden = false; });
  }
  playVideo.addEventListener('pointerdown', event => event.stopPropagation());
  playVideo.addEventListener('click', requestPlayback);
  source.addEventListener('playing', () => { playVideo.hidden = true; }, { signal: lifetime.signal });
  source.addEventListener('loadeddata', schedule, { signal: lifetime.signal });

  function stopFrameWatch() {
    if (frameCallback !== undefined) source.cancelVideoFrameCallback(frameCallback);
    frameCallback = undefined;
    needsVideoFrame = true;
  }
  function updateSeed(renderer, cell, bounds) {
    const visible = cell && !host.inert && !document.hidden && !window.frameElement?.hidden &&
      cell[0] >= bounds.firstColumn && cell[0] <= bounds.lastColumn &&
      cell[1] >= bounds.firstRow && cell[1] <= bounds.lastRow;
    if (!visible || source.readyState < 2) {
      stopFrameWatch();
      return;
    }
    if (uploadedTime === undefined || (source.requestVideoFrameCallback ? needsVideoFrame : uploadedTime !== source.currentTime)) {
      needsVideoFrame = false;
      renderer.uploadSeed(source);
      uploadedTime = source.currentTime;
    }
    if (source.requestVideoFrameCallback) {
      if (frameCallback === undefined) frameCallback = source.requestVideoFrameCallback(() => {
        needsVideoFrame = true;
        frameCallback = undefined;
        schedule();
      });
    } else if (!source.paused) schedule();
  }
  window.addEventListener('pagehide', event => {
    stopFrameWatch();
    if (!event.persisted) lifetime.abort();
  });

  function resetFrame() {
    stopFrameWatch();
    uploadedTime = undefined;
    departed = false;
  }

  function setMode() {
    const active = settings.view === 'entrance';
    enabled = active;
    direction = 0;
    requested = undefined;
    returnFrom = undefined;
    lastText = undefined;
    scene.dataset.handoff = '';
    scene.inert = false;
    scene.hidden = !active;
    resetFrame();
    pendingMeasure = true;
    if (active && !exhibitionVideo) {
      if (!video.src) video.src = videoUrl;
      requestPlayback();
    } else if (!active && !exhibitionVideo) video.pause();
    schedule();
  }

  document.fonts.ready.then(() => { pendingMeasure = true; schedule(); });

  function measure() { pendingMeasure = true; }

  function play(next) {
    if (next === 0) {
      direction = 0;
      returnFrom = undefined;
      requested = undefined;
    } else if (next < 0 && settings.entranceProgress === 1 && settings.position > 0.0001) {
      returnFrom ??= { position: settings.position, progress: 0 };
      requested = undefined;
      direction = -1;
    } else {
      returnFrom = undefined;
      if (next > 0 && settings.entranceProgress === 0) setPosition(0);
      if (next < 0 && settings.entranceProgress === 1 && settings.position > 0) setPosition(0);
      if (next > 0) requestPlayback();
      direction = next;
      requested = undefined;
    }
    schedule();
  }

  function seek(value) {
    direction = 0;
    returnFrom = undefined;
    requested = value;
    if (settings.entranceProgress === 1 && value < 1) setPosition(0);
    schedule();
  }

  function reset() {
    direction = 0;
    requested = undefined;
    returnFrom = undefined;
    settings.entranceProgress = 0;
    setPosition(0);
    resetFrame();

    sync();
    schedule();
  }

  function step(dt, renderer, tilesReady, seed, fontsReady = true) {
    eye = undefined;
    if (!enabled) return;
    if (renderer.flat) {
      scene.hidden = false;
      scene.dataset.handoff = '';
      direction = 0;
      requested = undefined;
      return;
    }
    if (returnFrom !== undefined) {
      returnFrom.progress = reduced.matches ? 1 : Math.min(1, returnFrom.progress + dt / 0.36);
      const position = returnFrom.position * (1 - easings.smooth(returnFrom.progress));
      setPosition(position);
      if (position === 0) returnFrom = undefined;
      else return { lens: 1, seed: seed.seed };
    }
    const stages = timeline(settings);
    const current = settings.entranceProgress;
    let next = requested ?? current;
    if (direction) next = reduced.matches ? Number(direction > 0) : clamp(current + direction * dt * 1000 / stages.total, 0, 1);
    // Keep PRODUCT intact until the field can be drawn, then run one uninterrupted timeline.
    if (next > current && current === 0 && (source.readyState < 2 || !fontsReady || !tilesReady)) next = current;
    if (requested === next) requested = undefined;
    if (next !== current) {
      settings.entranceProgress = next;
      sync();
    }
    if ((direction > 0 && next === 1) || (direction < 0 && next === 0)) direction = 0;

    const time = next * stages.total;
    const revealing = time >= stages.propagationStart;
    const handoff = time >= stages.handoffAt;
    // Keep the original layout measurable during the handoff and reverse.
    scene.hidden = false;
    const sceneState = handoff ? 'gallery' : revealing ? 'reveal' : '';
    if (scene.dataset.handoff !== sceneState) {
      scene.dataset.handoff = sceneState;
      scene.inert = handoff;
    }
    if (!handoff) {
      if (pendingMeasure) {
        text.measure();
        pendingMeasure = false;
      }
      const amount = 1 - phase(time, 0, settings.phaseA);
      const textProgress = amount === 0 ? null : reduced.matches ? 1 : amount;
      if (textProgress !== lastText) {
        text.render(textProgress);
        lastText = textProgress;
      }
      const scaleProgress = phase(time, stages.mediaStart, settings.phaseB);
      const moveProgress = phase(time, stages.mediaStart + settings.phaseB * 0.24, settings.phaseB * 0.76);
      eye = { seed: seed.seed, scale: easings[settings.scaleEase](scaleProgress), shift: easings[settings.moveEase](moveProgress) };
      if (surfaceContext && source.readyState >= 2 && !window.frameElement.hidden) {
        if (surface.width !== source.videoWidth) {
          surface.width = source.videoWidth;
          surface.height = source.videoHeight;
        }
        surfaceContext.drawImage(source, 0, 0);
      }
      if (next === 0 && departed && exhibitionVideo) {
        window.frameElement.dispatchEvent(new Event('bruma-product-return'));
      }
    }
    departed = next > 0;
    if (next === 1) return { lens: 1, seed: seed.seed };
    if (!revealing) return { lens: 0, front: 0 };
    const propagation = propagationEase(phase(time, stages.propagationStart, stages.propagationDuration));
    return {
      lens: easings[settings.easing](phase(time, stages.lensStart, settings.entranceLensDuration)),
      seed: seed.seed, seedVisible: handoff, front: 1 + propagation * (seed.furthest + settings.softness),
      softness: settings.softness, scale: settings.revealScale, opacity: settings.revealOpacity,
      shape: shapes[settings.propagationShape],
    };
  }

  function placeEye(mesh, rect) {
    if (!eye) return;
    const box = media.getBoundingClientRect();
    if (!box.width || !box.height) return;
    function transformMedia(transform) {
      surface.style.transform = transform;
    }
    if (!eye.scale && !eye.shift) {
      transformMedia('none');
      return;
    }
    const [column, row] = eye.seed;
    const corners = [[0, 0], [1, 0], [1, 1], [0, 1]];
    const mapped = corners.map(([u, v]) => mesh.position(column + u, row + v));
    const center = [0, 1].map((axis) => mapped.reduce((sum, point) => sum + point[axis], 0) / 4);
    const dx = rect.left - box.left;
    const dy = rect.top - box.top;
    const x = lerp(box.width / 2, dx + center[0] * rect.width, eye.shift);
    const y = lerp(box.height / 2, dy + center[1] * rect.height, eye.shift);
    const shape = corners.map(([u, v], i) => [
      x + lerp((u - 0.5) * box.width, (mapped[i][0] - center[0]) * rect.width, eye.scale),
      y + lerp((v - 0.5) * box.height, (mapped[i][1] - center[1]) * rect.height, eye.scale),
    ]);
    transformMedia(mapRectangle(shape, box.width, box.height));
  }

  return {
    setMode, play, seek, reset, measure, step, placeEye, updateSeed,
    restore(renderer) {
      currentRenderer = renderer;
      uploadedTime = undefined;
    },
    get active() { return enabled; },
    get moving() { return Boolean(direction || requested !== undefined || returnFrom !== undefined); },
    get ready() { return enabled && settings.entranceProgress === 1 && !direction; },
    get textureBytes() { return currentRenderer && uploadedTime !== undefined ? source.videoWidth * source.videoHeight * 4 : 0; },
  };
}
