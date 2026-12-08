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
  const poster = new Image();
  poster.className = 'entrance-poster';
  poster.alt = '';
  const returnFrame = new Image();
  returnFrame.className = 'entrance-return-frame';
  returnFrame.alt = '';
  returnFrame.hidden = true;
  const still = document.createElement('canvas');
  still.className = 'entrance-frame';
  still.hidden = true;
  still.setAttribute('aria-hidden', 'true');
  // The video owns the visible poster. Keep the fallback image offscreen for capture.
  media.append(still, returnFrame, playVideo);
  if (exhibitionVideo) video.remove();
  const text = createEraTextTrack(information, 540);
  let eye;
  let captured = false;
  let direction = 0;
  let requested;
  let returnFrom;
  let lastText;
  let lastVideoState;
  let enabled = false;
  let graphics;
  let pendingMeasure = true;
  let playbackAttempt = 0;
  let playbackTimer;
  let resumePoll;
  let autoplayBlocked = false;
  let captureDeadline;
  let resumeCover = false;
  let resumeTime = 0;
  let resumeFrames;
  let firstFrameAt;
  let frameWatch;
  let snapshotUrl;
  let snapshotVersion = 0;
  let returning = false;

  if (new URLSearchParams(location.search).get('eye')?.match(/^check[234]$/)) {
    const report = document.createElement('pre');
    report.style.cssText = 'position:fixed;bottom:6px;left:6px;margin:0;padding:5px;background:#111;color:white;font:12px/1.3 monospace;z-index:99;pointer-events:none';
    document.body.append(report);
    let lastEvent = 'init';
    for (const name of ['playing', 'pause', 'waiting', 'stalled', 'error', 'seeked']) {
      media.addEventListener(name, (event) => { if (event.target === video) lastEvent = name; }, true);
    }
    function updateReport() {
      const r = video.getBoundingClientRect();
      report.textContent = [
        'EYE 04 | ' + (scene.dataset.handoff || 'product') + ' | ' + lastEvent,
        't=' + video.currentTime.toFixed(2) + ' paused=' + Number(video.paused) +
          ' ready=' + video.readyState + ' err=' + (video.error?.code || 0),
        'frames=' + (video.getVideoPlaybackQuality?.().totalVideoFrames ?? '-') +
          ' cover=' + Number(!returnFrame.hidden) + ' still=' + Number(!still.hidden),
        'box=' + [r.x, r.y, r.width, r.height].map(Math.round).join(','),
      ].join('\n');
    }
    updateReport();
    setInterval(updateReport, 400);
  }

  function prepareReturnFrame(source) {
    const version = ++snapshotVersion;
    returnFrame.src = posterUrl;
    if (snapshotUrl) URL.revokeObjectURL(snapshotUrl);
    snapshotUrl = undefined;
    if (source !== video) return;
    // Keep an ordinary image across the handoff so playback cannot clear the cover.
    still.toBlob((blob) => {
      if (!blob || version !== snapshotVersion) return;
      const url = URL.createObjectURL(blob);
      const snapshot = new Image();
      snapshot.src = url;
      snapshot.decode().then(() => {
        if (version === snapshotVersion) {
          snapshotUrl = url;
          returnFrame.src = url;
        } else URL.revokeObjectURL(url);
      }, () => URL.revokeObjectURL(url));
    }, 'image/jpeg', 0.96);
  }

  function showPlayButton() {
    playVideo.hidden = !enabled || settings.entranceProgress !== 0 ||
      (!resumeCover && !video.paused && video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA);
  }

  function stopPlaybackWatch() {
    clearTimeout(playbackTimer);
    clearTimeout(resumePoll);
    if (frameWatch !== undefined) video.cancelVideoFrameCallback?.(frameWatch);
    frameWatch = undefined;
  }

  function cancelPlaybackWatch() {
    playbackAttempt++;
    stopPlaybackWatch();
  }

  function playbackVisible() {
    stopPlaybackWatch();
    autoplayBlocked = false;
    playVideo.hidden = true;
    if (resumeCover) {
      resumeCover = false;
      returnFrame.hidden = true;
    }
    schedule();
  }

  function hasAdvanced(time, minimum) {
    return resumeCover && !video.paused && !video.seeking &&
      video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA && Math.abs(time - resumeTime) >= minimum;
  }

  function framesAdvanced(time) {
    if (!hasAdvanced(time, 0.025)) return false;
    const count = video.getVideoPlaybackQuality?.().totalVideoFrames;
    if (count === undefined) return hasAdvanced(time, 0.12);
    if (count <= resumeFrames) return false;
    // One callback (or one queued frame) can precede a permanent iPad stall.
    // Require another increase on a later display update before uncovering.
    resumeFrames = count;
    const now = performance.now();
    firstFrameAt ??= now;
    return now - firstFrameAt >= 120;
  }

  function watchResume(attempt) {
    if (!resumeCover) return;
    // A covered video can advance on iPad without delivering a compositor callback.
    const poll = () => {
      if (!resumeCover || attempt !== playbackAttempt) return;
      if (framesAdvanced(video.currentTime)) playbackVisible();
      else resumePoll = setTimeout(poll, 120);
    };
    const watch = (_, { mediaTime }) => {
      frameWatch = undefined;
      if (!resumeCover || attempt !== playbackAttempt) return;
      if (framesAdvanced(mediaTime)) playbackVisible();
      else frameWatch = video.requestVideoFrameCallback(watch);
    };
    resumePoll = setTimeout(poll, 120);
    frameWatch = video.requestVideoFrameCallback?.(watch);
  }

  function requestPlayback() {
    const attempt = ++playbackAttempt;
    stopPlaybackWatch();
    autoplayBlocked = false;
    playVideo.hidden = true;
    video.defaultMuted = video.muted = true;
    video.playsInline = true;
    resumeTime = video.currentTime;
    firstFrameAt = undefined;
    resumeFrames = video.getVideoPlaybackQuality?.().totalVideoFrames;
    watchResume(attempt);
    playbackTimer = setTimeout(() => {
      if (attempt !== playbackAttempt) return;
      showPlayButton();
    }, 1500);
    video.play().catch((error) => {
      if (attempt !== playbackAttempt || error.name === 'AbortError') return;
      autoplayBlocked = error.name === 'NotAllowedError';
      showPlayButton();
      schedule();
    });
  }

  playVideo.addEventListener('pointerdown', (event) => event.stopPropagation());
  playVideo.addEventListener('click', () => {
    requestPlayback();
  });
  function bindVideo() {
    video.addEventListener('playing', (event) => {
      if (event.target === video && !resumeCover) playbackVisible();
    });
    video.addEventListener('timeupdate', () => {
      if (framesAdvanced(video.currentTime)) playbackVisible();
    });
    video.addEventListener('loadeddata', schedule);
    video.addEventListener('error', (event) => { if (event.target === video) { showPlayButton(); schedule(); } });
  }
  bindVideo();
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && resumeCover && enabled && settings.entranceProgress === 0) requestPlayback();
  });

  function showProduct(visible) {
    scene.hidden = !visible;
  }

  function resetFrame(keepCover = false) {
    cancelPlaybackWatch();
    resumeCover = keepCover && (captured || resumeCover);
    returning = false;
    if (captured) graphics?.clearSeed?.();
    captured = false;
    captureDeadline = undefined;
    still.hidden = true;
    returnFrame.hidden = !resumeCover;
    video.hidden = false;
  }

  function setMode() {
    const active = settings.view === 'entrance';
    enabled = active;
    direction = 0;
    requested = undefined;
    returnFrom = undefined;
    lastVideoState = undefined;
    lastText = undefined;
    scene.dataset.handoff = '';
    scene.inert = false;
    resetFrame();
    if (active) {
      showProduct(true);
      pendingMeasure = true;
      if (exhibitionVideo) {
        poster.src = posterUrl;
        lastVideoState = 'playing';
        schedule();
        return;
      }
      if (!video.src) {
        poster.src = posterUrl;
        poster.decode().then(schedule, schedule);
        video.src = videoUrl;
        video.load();
      }
      requestPlayback();
      lastVideoState = 'playing';
    } else {
      showProduct(false);
      playVideo.hidden = true;
      video.pause();
    }
    schedule();
  }

  document.fonts.ready.then(() => { pendingMeasure = true; schedule(); });

  function measure() { pendingMeasure = true; }

  function capture(renderer) {
    if (captured) return true;
    if (resumeCover) {
      resumeCover = false;
      cancelPlaybackWatch();
      video.pause();
      renderer.uploadSeed(still);
      captured = true;
      lastVideoState = 'transition';
      return true;
    }
    const sourceVideo = exhibitionVideo || video;
    const hasFrame = sourceVideo.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA;
    captureDeadline ??= performance.now() + 2500;
    if (!hasFrame && !video.error && !autoplayBlocked && performance.now() < captureDeadline) return false;
    const source = hasFrame ? sourceVideo
      : poster.complete && poster.naturalWidth ? poster : null;
    if (!source) return false;
    const width = source.videoWidth ?? source.naturalWidth;
    const height = source.videoHeight ?? source.naturalHeight;
    const size = Math.min(width, height);
    still.width = still.height = size;
    still.getContext('2d', { alpha: false }).drawImage(source, (width - size) / 2, (height - size) / 2,
      size, size, 0, 0, size, size);
    if (!exhibitionVideo) prepareReturnFrame(source);
    cancelPlaybackWatch();
    sourceVideo.pause();
    renderer.uploadSeed(still);
    captured = true;
    lastVideoState = 'transition';
    return true;
  }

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
      if (next > 0 && captured) video.pause();
      direction = next;
      requested = undefined;
    }
    schedule();
  }

  // Start the decoder inside the trusted swipe release, while the captured frame
  // still covers the transition. The final handoff also handles non-touch input.
  function resumeOnRelease() {
    if (!exhibitionVideo && enabled && direction < 0 && captured && video.paused) {
      video.play().catch(() => {});
    }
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
    lastVideoState = undefined;
    sync();
    schedule();
  }

  function step(dt, renderer, ready, seed) {
    eye = undefined;
    if (!enabled) return;
    if (renderer.flat) {
      showProduct(true);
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
      else return { lens: 1, seed: captured ? seed.seed : null };
    }
    const stages = timeline(settings);
    const current = settings.entranceProgress;
    let next = requested ?? current;
    if (direction) next = reduced.matches ? Number(direction > 0) : clamp(current + direction * dt * 1000 / stages.total, 0, 1);
    const canBegin = (exhibitionVideo || video).readyState >= HTMLMediaElement.HAVE_CURRENT_DATA || poster.naturalWidth > 0;
    if (next > current && (!canBegin || !ready)) next = current;
    const captureAt = stages.handoffAt - Math.min(34, settings.phaseB * 0.06);
    if (next * stages.total >= captureAt && !capture(renderer)) next = current;
    if (next < current) returning = true;
    if (requested === next) requested = undefined;
    if (next !== current) {
      settings.entranceProgress = next;
      sync();
    }
    if ((direction > 0 && next === 1) || (direction < 0 && next === 0)) direction = 0;

    const time = next * stages.total;
    const revealing = time >= stages.propagationStart;
    const handoff = time >= stages.handoffAt && captured;
    // Keep the original layout measurable during the handoff and reverse.
    showProduct(true);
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
      if (amount !== lastText) {
        text.render(amount || null);
        lastText = amount;
      }
      const scaleProgress = phase(time, stages.mediaStart, settings.phaseB);
      const moveProgress = phase(time, stages.mediaStart + settings.phaseB * 0.24, settings.phaseB * 0.76);
      eye = { seed: seed.seed, scale: easings[settings.scaleEase](scaleProgress), shift: easings[settings.moveEase](moveProgress) };
      if (next === 0 && lastVideoState !== 'playing') {
        resetFrame(true);
        if (exhibitionVideo) {
          resetFrame();
          window.frameElement.dispatchEvent(new Event('bruma-product-return'));
        } else requestPlayback();
        lastVideoState = 'playing';
      } else if (next > 0) {
        playVideo.hidden = true;
        returnFrame.hidden = !resumeCover && !(captured && returning);
        if (exhibitionVideo) {
          returnFrame.hidden = true;
          if (!captured) {
            const source = exhibitionVideo.readyState >= 2 ? exhibitionVideo : poster;
            const size = exhibitionVideo.videoWidth || poster.naturalWidth;
            if (size) {
              if (still.width !== size) still.width = still.height = size;
              still.getContext('2d').drawImage(source, 0, 0, size, size);
            }
          }
          still.hidden = false;
        } else still.hidden = !captured || returning;
        lastVideoState = 'transition';
      }
    }
    if (next === 1) return { lens: 1, seed: captured ? seed.seed : null };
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
      for (const layer of [video, still, returnFrame]) layer.style.transform = transform;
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
    setMode, play, seek, reset, measure, step, placeEye, resumeOnRelease,
    restore(renderer) {
      graphics = renderer;
      if (captured) renderer?.uploadSeed?.(still);
    },
    get active() { return enabled; },
    get moving() { return Boolean(direction || requested !== undefined || returnFrom !== undefined); },
    get ready() { return enabled && settings.entranceProgress === 1 && !direction; },
    get textureBytes() { return captured ? still.width * still.height * 4 * 4 / 3 : 0; },
  };
}
