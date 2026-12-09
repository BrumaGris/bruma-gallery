import { approvedMotion } from './exhibition-motion.js';
import { createCubeStage, createPrecisionWidthSync } from './cube-stage.js';
import { cubeTransitions as cube } from './cube-config.js';
import { createInterludes } from './interludes.js';
import { hasPlaybackHeadroom, mediaFailed, mediaPresentable, pauseMedia, prepareMedia, preparePoster, waitForMediaPresentation } from './media-loader.js';

// A rift is two edges sharing the same visible exhibit on either side.
const route = [
  { exhibit: 0 }, { exhibit: 1 }, { exhibit: 2 }, { exhibit: 3 },
  { exhibit: 3, rift: 1 }, { exhibit: 3 }, { exhibit: 4 }, { exhibit: 5 }, { exhibit: 6 }, { exhibit: 7 },
];
const edges = [cube.promptToControl, cube.controlExhibits, cube.controlExhibits,
  null, null, cube.controlToPrecision, cube.precisionExhibits, cube.precisionExhibits, cube.precisionToProduct];

export function createExtensionRoute(stage, overlay, prompt, dreamStack, promptStack, product) {
  const root = document.documentElement;
  const rifts = createInterludes(overlay);
  const preference = matchMedia('(prefers-reduced-motion: reduce)');
  const slides = [prompt, ...stage.querySelectorAll('.cube-slide'), product];
  const precision = slides.at(-2);
  const syncPrecisionWidth = createPrecisionWidthSync(precision);
  const dream = document.querySelector('#era-01');
  const isPrompt = () => root.hasAttribute('data-prompt-arrived');
  let position = 0;
  let rotation;
  let menuRequest;
  const renderer = createCubeStage(stage, slides, {
    externalFirst: true,
    beforeMeasure() {
      if (rotation?.config === cube.precisionToProduct) syncPrecisionWidth();
    },
  });

  const lab = import.meta.env.DEV && window.frameElement && new URLSearchParams(location.search).has('motion-session') && parent.motionLab;
  const productVideo = renderer.videos.at(-1);
  let galleryFrame;
  let enterPending = false;

  function resumePendingGallery() {
    if (enterPending) enterGallery();
  }

  productVideo.addEventListener('loadeddata', resumePendingGallery);
  document.querySelector('#menu-popup').addEventListener('close', resumePendingGallery);

  function warmGallery() {
    if (galleryFrame) return;
    galleryFrame = document.createElement('iframe');
    galleryFrame.title = 'Gallery and Footer';
    galleryFrame.className = 'exhibition-gallery';
    galleryFrame.hidden = true;
    galleryFrame.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;border:0;z-index:5';
    galleryFrame.src = import.meta.env.BASE_URL + 'gallery-playground/?preset=review&mode=entrance&exhibition=1';
    if (import.meta.env.DEV && lab) galleryFrame.src = '/motion-field/?preset=review&mode=entrance&exhibition=1&motion-session=1';
    galleryFrame.addEventListener('bruma-gallery-initialized', (event) => {
      if (event.currentTarget === galleryFrame && enterPending) enterGallery();
    });
    galleryFrame.addEventListener('bruma-gallery-ready', (event) => {
      root.toggleAttribute('data-gallery-ready', !galleryFrame.hidden && event.detail);
    });
    galleryFrame.addEventListener('bruma-product-return', () => {
      root.removeAttribute('data-gallery-ready');
      galleryFrame.hidden = true;
      stage.inert = false;
      stage.tabIndex = -1;
      stage.focus({ preventScroll: true });
      prepare(route[position].exhibit, true);
    });
    document.body.append(galleryFrame);
  }

  function enterGallery() {
    warmGallery();
    const start = galleryFrame?.contentWindow.startExhibitionGallery;
    // The Gallery samples this player into a canvas, so keep PRODUCT's poster visible until then.
    enterPending = !start || productVideo.readyState < HTMLMediaElement.HAVE_CURRENT_DATA ||
      root.hasAttribute('data-menu-open');
    if (enterPending) return;
    galleryFrame.dataset.preparing = '';
    galleryFrame.hidden = false;
    stage.inert = true;
    start();
  }

  function closeGallery() {
    galleryFrame?.remove();
    galleryFrame = undefined;
    enterPending = false;
    stage.inert = false;
    root.removeAttribute('data-gallery-ready');
  }

  function video(index) {
    return index === 0 ? promptStack.currentVideo : renderer.videos[index];
  }

  function prepare(index, play = false) {
    const media = video(index);
    if (!media) return;
    if (index === 0) {
      promptStack.prepareCurrent({ play });
      return;
    }
    prepareMedia(media, { play, warmFrame: !play && hasPlaybackHeadroom(video(route[position].exhibit)) });
  }

  function prepareNext() {
    const { exhibit } = route[position];
    const previous = route[position - 1];
    if (previous) preparePoster(video(previous.exhibit));
    if (exhibit === 3 && position === 3) rifts.prepare(1);
    else if (position < edges.length) prepare(route[position + 1].exhibit);
  }

  function settle(next, play = true) {
    const scrollOffset = next === position ? rotation?.scrollOffset ?? 0 : 0;
    const previous = route[position].exhibit;
    rotation = undefined;
    position = next;
    enterPending = false;
    if (next >= route.length - 4) warmGallery();
    const { exhibit } = route[position];
    precision.style.removeProperty('inline-size');
    renderer.settle(exhibit);
    stage.hidden = exhibit === 0;
    stage.scrollTop = scrollOffset;
    root.toggleAttribute('data-extension', exhibit !== 0);
    delete root.dataset.cubeRotation;
    prompt.style.removeProperty('--prompt-offset');
    prompt.inert = exhibit !== 0;
    if (previous === 0 && exhibit) pauseMedia(promptStack.currentVideo);
    renderer.videos.slice(1).forEach((item, index) => {
      if (index + 1 !== exhibit) pauseMedia(item);
    });
    if (play) {
      prepare(exhibit, true);
      prepareNext();
    }
  }

  function tick(now) {
    const state = rotation;
    let elapsed = Math.min(50, now - (state.previous ?? now));
    state.previous = now;
    const { first, last, config, edge } = state;
    if (!root.hasAttribute('data-menu-open')) {
      if (!state.started && state.progress === Number(state.direction > 0)) {
        settle(position);
        return;
      }
      const pair = [video(first), video(last)];
      if (pair.some((item) => mediaFailed(item) && !mediaPresentable(item))) {
        settle(position);
        return;
      }
      if (pair.every(mediaPresentable)) {
        if (preference.matches) {
          settle(edge + Number(state.direction > 0));
          return;
        }
        if (!state.started) {
          if (first === 0) prompt.style.setProperty('--prompt-offset', -prompt.getBoundingClientRect().top + 'px');
          root.dataset.cubeRotation = first === 0 ? 'prompt' : config.scope;
          stage.hidden = false;
          stage.scrollTop = 0;
          const alignEraFaces = config === cube.precisionToProduct;
          renderer.start(first, config.scope, route[position].exhibit, config.scrambleDuration, {
            alignEraFaces, scrollOffset: state.scrollOffset,
          });
          if (alignEraFaces) elapsed = 0;
          state.started = true;
        }
        state.progress = Math.max(0, Math.min(1, state.progress + elapsed * state.direction / (config.duration * state.multiplier)));
        if (state.progress === Number(state.direction > 0)) {
          settle(edge + state.progress);
          return;
        }
        renderer.render(state.progress, config);
      }
    }
    requestAnimationFrame(tick);
  }

  function ownsDirection(direction) {
    if (rotation || rifts.active !== undefined) return true;
    if (position > 0) {
      if (stage.scrollHeight - stage.clientHeight > 2 && !route[position].rift) {
        const remaining = stage.scrollHeight - stage.clientHeight - stage.scrollTop;
        if (direction > 0 ? remaining > 2 : stage.scrollTop > 2) return false;
      }
      return true;
    }
    if (isPrompt()) return direction > 0 && promptStack.atEnd && prompt.getBoundingClientRect().bottom <= root.clientHeight + 2;
    return dreamStack.atEnd && (rifts.position(0) === 1 ||
      (direction > 0 ? rifts.position(0) === 0 : rifts.position(0) === 2)) &&
      dream.getBoundingClientRect().bottom <= root.clientHeight + 2;
  }

  function navigate(direction) {
    if (rifts.active !== undefined) return rifts.navigate(rifts.active, direction);
    if (rotation) {
      rotation.direction = direction;
      return true;
    }
    if (!ownsDirection(direction)) return false;
    if (position === 0 && !isPrompt()) return rifts.navigate(0, direction);
    const next = position + direction;
    if (!route[next]) {
      if (direction > 0) enterGallery();
      return true;
    }
    enterPending = false;
    const edge = Math.min(position, next);
    const config = edges[edge];
    if (!config) return rifts.navigate(1, direction);
    const first = route[edge].exhibit;
    const last = route[edge + 1].exhibit;
    const scrollOffset = config === cube.precisionToProduct ? stage.scrollTop : 0;
    rotation = { edge, first, last, config, direction, scrollOffset, progress: Number(direction < 0) };
    rotation.multiplier = (import.meta.env.DEV && lab ? lab.values : approvedMotion())['edge' + edge];
    prepare(first, true);
    prepare(last, true);
    requestAnimationFrame(tick);
    return true;
  }

  function syncRift() {
    // The full-screen reveal separates the before/after positions of Outpainting.
    if (position >= 3 && position <= 5 && !rotation) position = 3 + rifts.position(1);
  }

  const update = () => {
    if (!rotation?.started) return;
    renderer.measure();
    renderer.render(rotation.progress, rotation.config);
  };
  window.addEventListener('resize', update);
  window.visualViewport?.addEventListener('resize', update);

  return {
    ...(import.meta.env.DEV && lab ? {
      openTuningGallery(target) {
        warmGallery();
        galleryFrame.dataset.destination = target;
        enterGallery();
      },
    } : {}),
    ownsDirection(direction) { syncRift(); return ownsDirection(direction); },
    navigate(direction) { syncRift(); return navigate(direction); },
    get galleryVisible() { return Boolean(galleryFrame && !galleryFrame.hidden); },
    get active() { return Boolean(rotation) || rifts.active !== undefined; },
    openDream: () => rifts.navigate(0, 1),
    warmDream: () => rifts.prepare(0),
    warmPrompt: () => prepare(1),
    async jumpToEra(name, signal) {
      const late = { control: 1, precision: 6, product: 9 };
      if (Object.hasOwn(late, name)) return this.jumpWhenReady(late[name], signal);
      if (!['dream', 'prompt', 'opening'].includes(name) || rotation) return false;
      const toPrompt = name === 'prompt';
      const opening = name === 'opening';
      if (!opening) {
        const media = (toPrompt ? promptStack : dreamStack).firstVideo;
        prepareMedia(media, { immediate: true });
        if (!await waitForMediaPresentation(media, signal) || signal.aborted) return false;
      }
      closeGallery();
      settle(0, false);
      rifts.reset(0, toPrompt ? 2 : 0);
      rifts.reset(1, 0);
      root.toggleAttribute('data-era-arrived', !opening && !preference.matches);
      root.toggleAttribute('data-prompt-arrived', toPrompt);
      promptStack.showFirst({ play: toPrompt });
      if (toPrompt) {
        dreamStack.showLast({ play: false });
        preparePoster(dreamStack.lastVideo);
      } else dreamStack.showFirst({ play: !opening });
      window.scrollTo({ top: opening ? 0 : (toPrompt ? prompt : dream).offsetTop, behavior: 'instant' });
      return true;
    },
    async jumpWhenReady(next, signal) {
      if (rotation || !route[next]) return false;
      const { exhibit } = route[next];
      const target = exhibit === 0 ? promptStack.lastVideo : video(exhibit);
      menuRequest = { target, signal };
      prepareMedia(target, { immediate: true });
      const ready = await waitForMediaPresentation(target, signal);
      if (!ready || signal.aborted) {
        if (target !== video(route[position].exhibit) &&
          (menuRequest.signal === signal || menuRequest.target !== target)) pauseMedia(target);
        return false;
      }
      return this.jump(next);
    },
    jump(next) {
      if (rotation) return false;
      closeGallery();
      // A backward visit from PROMPT lands on the final DREAM exhibit.
      dreamStack.showLast({ play: false });
      rifts.reset(0, 2);
      rifts.reset(1, next >= 5 ? 2 : 0);
      root.toggleAttribute('data-era-arrived', !preference.matches);
      root.setAttribute('data-prompt-arrived', '');
      promptStack.showLast({ play: next === 0 });
      window.scrollTo({ top: prompt.offsetTop, behavior: 'instant' });
      settle(next);
      if (next === 4) rifts.navigate(1, 1);
      return true;
    },
  };
}
