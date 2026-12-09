import { createEraTextTrack } from './era-transition.js';
import { exhibitMotion } from './exhibit-motion-config.js';
import { phaseAt } from './scene-motion-config.js';
import { clearExhibitMedia, measureExhibitEntry, renderExhibitMedia } from './exhibit-media-motion.js';
import { hasPlaybackHeadroom, mediaFailed, mediaPresentable, pauseMedia, prepareMedia, preparePoster } from './media-loader.js';

export function createExhibitStack(era, { isInView, onSettled } = {}) {
  const root = document.documentElement;
  const preference = matchMedia('(prefers-reduced-motion: reduce)');
  const media = era.querySelector('.era-slide__media');
  const number = era.querySelector('[data-exhibit-number]');
  const announcement = era.querySelector('[data-exhibit-announcement]');
  const { duration, playbackRate, clearance, text } = exhibitMotion;
  const copies = [...era.querySelectorAll('.era-slide__exhibit-copy')];
  const slides = [...media.querySelectorAll('video')].map((video, index) => ({
    video,
    copy: copies[index],
    track: createEraTextTrack(copies[index], text.duration * text.swapAt),
  }));
  let current = 0;
  let displayed = 0;
  let transition;
  let prefetchNext = true;

  function prepare(index, play = false) {
    const slide = slides[index];
    if (!slide) return;
    prepareMedia(slide.video, { play, warmFrame: !play && index === current + 1 && hasPlaybackHeadroom(slides[current].video) });
  }

  slides.forEach(({ video }, index) => {
    video.addEventListener('loadeddata', () => {
      if (current === index && !transition && prefetchNext && isInView?.()) prepare(index + 1);
    }, { once: true });
  });

  function showCopy(index) {
    if (index === displayed) return;
    slides[displayed].copy.removeAttribute('data-exhibit-visible');
    slides[index].copy.setAttribute('data-exhibit-visible', '');
    displayed = index;
    number.textContent = String(index + 1);
    announcement.textContent = 'Slide ' + (index + 1) + ' of ' + slides.length;
  }

  function render() {
    const { lower, upper, time, entry } = transition;
    renderExhibitMedia(slides[lower].video, slides[upper].video, time, entry, exhibitMotion);

    const phase = phaseAt(time, text);
    const beforeSwap = phase < text.swapAt;
    const index = beforeSwap ? lower : upper;
    showCopy(index);
    slides[index].track.render(beforeSwap ? 1 - phase / text.swapAt : (phase - text.swapAt) / (1 - text.swapAt));
  }

  function settle(index, play = true) {
    cancelAnimationFrame(transition.frame);
    current = index;
    transition = undefined;
    delete root.dataset.exhibitTransition;
    slides.forEach(({ video, track }, i) => {
      track.render(1);
      video.hidden = i !== index;
      clearExhibitMedia(video);
      if (i !== index || !play) pauseMedia(video);
    });
    showCopy(index);
    if (play) {
      prepare(index, true);
      if (index > 0) preparePoster(slides[index - 1].video);
      if (slides[index].video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) prepare(index + 1);
      onSettled?.(index);
    }
  }

  function advance(now) {
    const state = transition;
    const elapsed = Math.max(0, now - state.previous) * playbackRate;
    state.previous = now;
    const target = state.direction > 0 ? state.upper : state.lower;
    const entering = slides[target].video;
    if (!root.hasAttribute('data-menu-open')) {
      if (state.time === (state.direction > 0 ? duration : 0)) {
        settle(target);
        return;
      }
      if (mediaFailed(entering) && !mediaPresentable(entering)) {
        settle(current);
        return;
      }
      if (mediaPresentable(entering)) {
        if (preference.matches) {
          settle(target);
          return;
        }
        state.time = Math.min(duration, Math.max(0, state.time + state.direction * elapsed));
        if (state.time === (state.direction > 0 ? duration : 0)) {
          settle(target);
          return;
        }
        render();
      }
    }
    state.frame = requestAnimationFrame(advance);
  }

  function ownsDirection(next) {
    if (transition) return true;
    const visible = isInView ? isInView()
      : root.hasAttribute('data-era-arrived') || root.hasAttribute('data-era-in-view');
    if (!visible) return false;
    return current + next >= 0 && current + next < slides.length;
  }

  function navigate(next) {
    if (!ownsDirection(next)) return false;
    if (!transition) {
      const lower = Math.min(current, current + next);
      const upper = lower + 1;
      transition = {
        lower, upper, direction: next, time: next > 0 ? 0 : duration,
        previous: performance.now(), entry: measureExhibitEntry(media, clearance),
      };
      for (const index of [lower, upper]) {
        slides[index].track.measure();
        slides[index].video.hidden = false;
        prepare(index, true);
      }
      slides[upper].video.style.zIndex = '1';
      root.dataset.exhibitTransition = '';
      if (preference.matches && mediaPresentable(slides[current + next].video)) {
        settle(current + next);
      }
      else {
        render();
        transition.frame = requestAnimationFrame(advance);
      }
    } else {
      transition.direction = next;
    }
    return true;
  }

  function resize() {
    if (!transition) return;
    transition.entry = measureExhibitEntry(media, clearance);
    slides[transition.lower].track.measure();
    slides[transition.upper].track.measure();
    render();
  }
  window.addEventListener('resize', resize);
  window.visualViewport?.addEventListener('resize', resize);

  return {
    get firstVideo() { return slides[0].video; },
    showFirst({ play = true } = {}) {
      if (transition) cancelAnimationFrame(transition.frame);
      transition = { frame: undefined };
      settle(0, play);
    },
    showLast({ play = true } = {}) {
      if (transition) cancelAnimationFrame(transition.frame);
      transition = { frame: undefined };
      settle(slides.length - 1, play);
    },
    prepareFirst: (play = false) => { if (current === 0) prepare(0, play); },
    prepareCurrent({ play = false, prepareNext = false } = {}) {
      prefetchNext = prepareNext;
      prepare(current, play);
      if (prepareNext && slides[current].video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) prepare(current + 1);
    },
    get currentVideo() { return slides[current].video; },
    get lastVideo() { return slides.at(-1).video; },
    get atStart() { return current === 0; },
    get atEnd() { return current === slides.length - 1; },
    ownsDirection,
    navigate,
    get active() { return Boolean(transition); },
  };
}
