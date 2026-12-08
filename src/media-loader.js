const RETRY_AFTER = 12000;
const records = new WeakMap();
const foreground = new Set();
let warming;
let queued;

const hasFrame = (video) => video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA;

// Only promote a speculative video when the current player has runway.
export function hasPlaybackHeadroom(video) {
  const end = Math.min(video.duration, video.currentTime + 2);
  for (let i = 0; i < video.buffered.length; i++) {
    if (video.buffered.start(i) <= video.currentTime && video.buffered.end(i) >= end) return true;
  }
  return false;
}

function drain() {
  if (warming || !queued || foreground.size) return;
  const { video, src, warmFrame } = queued;
  queued = undefined;
  warming = video;
  start(video, { src, play: false, immediate: false, warmFrame });
}

function release(video) {
  if (warming === video) warming = undefined;
  foreground.delete(video);
  queueMicrotask(drain);
}

function poster(video, state) {
  const name = video.dataset.poster;
  if (!name || (name === state.posterName && state.poster)) return;
  state.posterName = name;
  state.posterReady = false;
  video.removeAttribute('poster');
  const image = new Image();
  state.poster = new Promise((resolve) => {
    image.onload = () => {
      if (state.posterName !== name) {
        resolve(false);
        return;
      }
      video.poster = image.src;
      state.posterReady = true;
      resolve(true);
    };
    image.onerror = () => {
      if (state.posterName === name) state.poster = undefined;
      resolve(false);
    };
  });
  image.src = import.meta.env.BASE_URL + 'images/exhibits/' + name;
}

function observe(video) {
  const state = { retries: 0, failed: false };
  records.set(video, state);

  function retry() {
    clearTimeout(state.timer);
    if (!foreground.has(video) || state.retries >= 1) {
      state.failed = true;
      release(video);
      return;
    }
    state.retries++;
    video.load();
    if (state.play) video.play().catch(() => {});
    watchdog();
  }

  function watchdog() {
    clearTimeout(state.timer);
    if ((foreground.has(video) || warming === video) && !hasFrame(video)) {
      state.timer = setTimeout(retry, RETRY_AFTER);
    }
  }

  video.addEventListener('progress', watchdog);
  video.addEventListener('loadedmetadata', () => {
    if (state.resumeTime > 0) video.currentTime = Math.min(state.resumeTime, video.duration);
    state.resumeTime = 0;
    if (warming === video && !state.warmFrame) {
      clearTimeout(state.timer);
      release(video);
    }
  });
  video.addEventListener('loadeddata', () => {
    clearTimeout(state.timer);
    state.failed = false;
    release(video);
  });
  video.addEventListener('error', () => {
    // Let the browser try the next <source>, including the alternate alpha codec.
    setTimeout(() => {
      if (video.error || video.networkState === HTMLMediaElement.NETWORK_NO_SOURCE) retry();
    }, 0);
  }, true);
  state.watchdog = watchdog;
  return state;
}

function start(video, { src, play, immediate, warmFrame = false }) {
  const state = records.get(video) ?? observe(video);
  if (state.suspended) {
    if (src && src !== state.detachedSource) state.resumeTime = 0;
    src ??= state.detachedSource;
    state.suspended = false;
  }
  const template = video.querySelector('template');
  const replace = src && video.getAttribute('src') !== src;
  const reload = template || state.failed || video.error;
  poster(video, state);

  state.play = play;
  state.warmFrame = warmFrame;
  if (!immediate && template) video.autoplay = false;
  if (replace || template || state.failed) {
    state.failed = false;
    state.retries = 0;
  }
  if (immediate || warmFrame) video.preload = 'auto';
  else if (video.preload !== 'auto') video.preload = 'metadata';
  if (replace) video.src = src;
  if (template) template.replaceWith(template.content);
  if (!replace && reload) video.load();

  if (play && video.paused) video.play().catch(() => {});
  if (hasFrame(video) || (!immediate && !warmFrame && video.readyState >= HTMLMediaElement.HAVE_METADATA)) release(video);
  else state.watchdog();
}

export function prepareMedia(video, { src, play = false, immediate = play, warmFrame = false } = {}) {
  const state = records.get(video);
  const same = !src || video.getAttribute('src') === src;
  if (!immediate) {
    const ready = warmFrame ? hasFrame(video) : video.readyState >= HTMLMediaElement.HAVE_METADATA;
    if (same && (foreground.has(video) || ready || (warming === video && (!warmFrame || state?.warmFrame)))) return;
    if (warming === video) warming = undefined;
    queued = { video, src, warmFrame };
    drain();
    return;
  }
  if (queued?.video === video) queued = undefined;
  if (warming === video) warming = undefined;
  if (!hasFrame(video) || !same) foreground.add(video);
  if (state?.failed) state.retries = 0;
  start(video, { src, play, immediate });
}

export function pauseMedia(video, { suspend = true } = {}) {
  if (queued?.video === video) queued = undefined;
  const state = records.get(video);
  if (state) {
    state.play = false;
    clearTimeout(state.timer);
  }
  video.pause();
  release(video);
  if (!suspend || !state || video.networkState !== HTMLMediaElement.NETWORK_LOADING) return;

  // Browsers can keep fetching after pause(). Retain completed buffers and stop active transfers.
  state.resumeTime = video.currentTime;
  state.detachedSource = video.getAttribute('src');
  state.suspended = true;
  video.preload = 'none';
  video.autoplay = false;
  video.removeAttribute('src');
  const sources = [...video.querySelectorAll('source')];
  if (sources.length) {
    const template = document.createElement('template');
    template.content.append(...sources);
    video.append(template);
  }
  video.load();
}

export function mediaFailed(video) {
  return records.get(video)?.failed ?? Boolean(video.error);
}

export function mediaPresentable(video) {
  return hasFrame(video) || records.get(video)?.posterReady === true;
}

export function waitForMediaPresentation(video, signal) {
  if (signal.aborted || mediaPresentable(video)) return Promise.resolve(!signal.aborted);
  return new Promise((resolve) => {
    const listeners = new AbortController();
    function done(ready) {
      listeners.abort();
      clearTimeout(timeout);
      resolve(ready);
    }
    const timeout = setTimeout(() => done(false), RETRY_AFTER);
    video.addEventListener('loadeddata', () => done(true), { once: true, signal: listeners.signal });
    signal.addEventListener('abort', () => done(false), { once: true, signal: listeners.signal });
    records.get(video)?.poster?.then((ready) => { if (ready) done(true); });
  });
}
