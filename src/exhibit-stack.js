import { createEraTextTrack } from './era-transition.js';
import { exhibitMotion } from './exhibit-motion-config.js';
import { phaseAt } from './scene-motion-config.js';

export function createExhibitStack(era) {
  const root = document.documentElement;
  const preference = matchMedia('(prefers-reduced-motion: reduce)');
  const media = era.querySelector('.era-slide__media');
  const number = era.querySelector('[data-exhibit-number]');
  const announcement = era.querySelector('[data-exhibit-announcement]');
  const { duration, playbackRate, clearance, incoming, outgoing, text } = exhibitMotion;
  const copies = [...era.querySelectorAll('.era-slide__exhibit-copy')];
  const slides = [...media.querySelectorAll('video')].map((video, index) => ({
    video,
    source: video.querySelector('template'),
    copy: copies[index],
    track: createEraTextTrack(copies[index], text.duration * text.swapAt),
  }));
  let current = 0;
  let displayed = 0;
  let transition;

  function prepare(index, play = false) {
    const slide = slides[index];
    if (!slide) return;
    const { video, source } = slide;
    if (source.isConnected) {
      video.preload = 'auto';
      source.replaceWith(source.content);
      video.load();
    }
    if (play && video.paused) video.play().catch(() => {});
  }

  slides.forEach(({ video }, index) => {
    video.addEventListener('loadeddata', () => {
      if (current === index && !transition) prepare(index + 1);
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

  function measureEntry() {
    const viewport = window.visualViewport;
    const bottom = viewport ? viewport.offsetTop + viewport.height : innerHeight;
    return Math.max(clearance, bottom - media.getBoundingClientRect().top + clearance);
  }

  function render() {
    const { lower, upper, time, travel } = transition;
    const fade = phaseAt(time, outgoing);
    const enter = phaseAt(time, incoming);
    slides[lower].video.style.transform = 'scale(' + (1 + (outgoing.scale - 1) * fade) + ')';
    slides[lower].video.style.opacity = 1 + (outgoing.opacity - 1) * fade;
    slides[upper].video.style.transform = 'translateY(' + (travel * (1 - enter)) + 'px)';

    const phase = phaseAt(time, text);
    const beforeSwap = phase < text.swapAt;
    const index = beforeSwap ? lower : upper;
    showCopy(index);
    slides[index].track.render(beforeSwap ? 1 - phase / text.swapAt : (phase - text.swapAt) / (1 - text.swapAt));
  }

  function settle(index) {
    cancelAnimationFrame(transition.frame);
    current = index;
    transition = undefined;
    delete root.dataset.exhibitTransition;
    slides.forEach(({ video, track }, i) => {
      track.render(1);
      video.hidden = i !== index;
      video.style.removeProperty('opacity');
      video.style.removeProperty('transform');
      video.style.removeProperty('z-index');
      if (i !== index && !video.paused) video.pause();
    });
    showCopy(index);
    prepare(index, true);
    if (slides[index].video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) prepare(index + 1);
  }

  function advance(now) {
    const state = transition;
    const elapsed = Math.max(0, now - state.previous) * playbackRate;
    state.previous = now;
    const target = state.direction > 0 ? state.upper : state.lower;
    const entering = slides[target].video;
    if (!root.hasAttribute('data-menu-open')) {
      if (entering.error) {
        settle(current);
        return;
      }
      if (entering.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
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
    if (!(root.hasAttribute('data-era-arrived') || root.hasAttribute('data-era-in-view'))) return false;
    return current + next >= 0 && current + next < slides.length;
  }

  function navigate(next) {
    if (!ownsDirection(next)) return false;
    if (!transition) {
      const lower = Math.min(current, current + next);
      const upper = lower + 1;
      transition = {
        lower, upper, direction: next, time: next > 0 ? 0 : duration,
        previous: performance.now(), travel: measureEntry(),
      };
      for (const index of [lower, upper]) {
        slides[index].track.measure();
        slides[index].video.hidden = false;
        prepare(index, true);
      }
      slides[upper].video.style.zIndex = '1';
      root.dataset.exhibitTransition = '';
      if (preference.matches && slides[current + next].video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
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
    transition.travel = measureEntry();
    slides[transition.lower].track.measure();
    slides[transition.upper].track.measure();
    render();
  }
  window.addEventListener('resize', resize);
  window.visualViewport?.addEventListener('resize', resize);

  return {
    prepareFirst: () => { if (current === 0) prepare(0, true); },
    ownsDirection,
    navigate,
    get active() { return Boolean(transition); },
  };
}
