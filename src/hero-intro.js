import { prepareMedia } from './media-loader.js';
import { watchEyePlayback } from './hero-media.js';
import { createTextScramble } from './text-scramble.js';
import { watchOpeningScroll } from './opening-scroll.js';
import { lockOpeningScroll } from './opening-scroll-lock.js';

const COUNT_SMOOTHING_DURATION = 600;
const MAX_FRAME_STEP = 40;
const CRITICAL_RESOURCE_TIMEOUT = 7000;
const NEXT_SCREEN_WAIT = 1500;
const COMPLETED_VALUE_HOLD = 120;
const MENU_SCRAMBLE_DURATION = 450;
const SCROLL_SCRAMBLE_IN_DURATION = 650;
const SCROLL_SCRAMBLE_OUT_DURATION = 100;

function markOpening(name, detail) {
  if (import.meta.env.DEV) performance.mark('opening:' + name, { detail });
}

export function playHeroIntro(hero, onInteractive, upcoming, target) {
  const unlockScroll = lockOpeningScroll();
  markOpening('start');
  const motionPreference = matchMedia('(prefers-reduced-motion: reduce)');
  const reducedMotion = motionPreference.matches;
  const playScroll = createTextScramble(hero.querySelector('[data-scramble="scroll"]'), {
    duration: SCROLL_SCRAMBLE_IN_DURATION,
  });
  let interactive = false;
  let promptVisible = false;

  function setScrollPrompt(visible) {
    if (promptVisible === visible) return;
    promptVisible = visible;
    if (visible) {
      delete hero.dataset.scrollDismissed;
      hero.dataset.scrollVisible = '';
      playScroll();
    } else {
      playScroll({
        direction: 'out',
        duration: SCROLL_SCRAMBLE_OUT_DURATION,
        onFinish: () => { hero.dataset.scrollDismissed = ''; },
      });
    }
  }

  watchOpeningScroll(hero, (position) => {
    if (interactive && motionPreference.matches) setScrollPrompt(position === 0);
  });

  const menu = hero.querySelector('.hero__menu');
  const playMenu = createTextScramble(menu.querySelector('[data-scramble="menu"]'), {
    duration: MENU_SCRAMBLE_DURATION,
  });

  const indicators = hero.querySelectorAll('.hero__progress span');
  const video = hero.querySelector('.hero__eye');
  const poster = hero.querySelector('.hero__eye-poster');
  const logo = hero.querySelector('.hero__logo');
  const deadlineAt = Date.now() + CRITICAL_RESOURCE_TIMEOUT;
  let settleOpening;
  const openingReady = new Promise((resolve) => { settleOpening = resolve; });
  // The eye starts first. Its first moving frames release the next media requests.
  const critical = {
    fonts: { weight: 25 },
    logo: { weight: 20 },
    eyeFirstFrame: { weight: 15 },
    eyePlayback: { weight: 40 },
  };
  const criticalResources = Object.values(critical);
  const nextScreens = upcoming.map(() => ({ fraction: 0 }));
  let warming = false;
  const nextScreenEvents = new AbortController();
  let nextScreenDeadline;
  let nextScreenWaitElapsed = false;
  let openingReadyForRoute;
  let openingReason;
  function warmNextScreens() {
    if (warming) return;
    warming = true;
    if (target) {
      target.autoplay = false;
      prepareMedia(target, { immediate: true });
    }
    if (!upcoming.length) return;
    nextScreenDeadline = setTimeout(() => {
      nextScreenWaitElapsed = true;
      checkReadiness();
    }, NEXT_SCREEN_WAIT);
    upcoming.forEach((media, index) => {
      const item = nextScreens[index];
      function inspect() {
        if (item.done) return;
        const bufferTarget = Math.min(2, media.duration || 2);
        const buffered = media.buffered;
        const seconds = buffered.length && buffered.start(0) < 0.1 ? buffered.end(0) : 0;
        item.fraction = Math.min(1, seconds / bufferTarget);
        item.done = item.fraction >= 0.999 && media.readyState >= HTMLMediaElement.HAVE_FUTURE_DATA;
        if (item.done) checkReadiness();
        else scheduleCount();
      }

      media.autoplay = false;
      for (const name of ['progress', 'loadeddata', 'canplay', 'canplaythrough']) {
        media.addEventListener(name, inspect, { signal: nextScreenEvents.signal });
      }
      prepareMedia(media, { immediate: true });
      inspect();
    });
  }
  let posterSettled = false;
  let playbackFailure;
  let outcome;
  let previousTime;
  let countFrame;
  let progress = 0;
  let displayed = 0;

  function scheduleCount() {
    if (countFrame !== undefined || document.hidden || reducedMotion || progress === 100) return;
    countFrame = requestAnimationFrame(update);
  }

  function showScroll(animated) {
    promptVisible = true;
    hero.dataset.scrollVisible = '';
    markOpening('scroll-visible');
    function complete() {
      markOpening('scroll-final');
      unlockScroll();
      markOpening('scroll-unlocked');
      interactive = true;
      onInteractive(setScrollPrompt, playMenu);
    }
    if (animated) playScroll({ onFinish: complete });
    else complete();
  }

  async function reveal() {
    const scrambleOnReveal = (event) => {
      if (event.target === menu && event.propertyName === 'opacity') playMenu();
    };
    menu.addEventListener('transitionstart', scrambleOnReveal);
    hero.dataset.heroIntro = 'revealed';
    markOpening('interface-revealed');
    const reveals = [...logo.getAnimations(), ...menu.getAnimations()]
      .filter((animation) => animation.transitionProperty === 'opacity');
    await Promise.allSettled(reveals.map((animation) => animation.finished));
    menu.removeEventListener('transitionstart', scrambleOnReveal);
    showScroll(true);
  }

  function finish(mode, reason) {
    outcome = mode;
    hero.dataset.openingOutcome = mode;
    clearTimeout(deadline);
    clearTimeout(nextScreenDeadline);
    nextScreenEvents.abort();
    if (reducedMotion) document.removeEventListener('visibilitychange', onVisibilityChange);
    markOpening('ready', { mode, reason });
    settleOpening();
    if (reducedMotion) showScroll(false);
  }

  function checkDeadline() {
    if (!openingReadyForRoute && Date.now() >= deadlineAt) {
      openingReadyForRoute = 'fallback';
      openingReason = playbackFailure ?? 'timeout';
      checkReadiness();
    }
  }

  function onVisibilityChange() {
    checkDeadline();
    if (document.hidden) {
      cancelAnimationFrame(countFrame);
      countFrame = previousTime = undefined;
    } else {
      scheduleCount();
    }
  }

  function checkReadiness() {
    if (!outcome) {
      if (criticalResources.every(({ ready }) => ready)) {
        openingReadyForRoute = 'video';
      } else if (critical.fonts.ready !== undefined && critical.logo.ready !== undefined
        && posterSettled && criticalResources.some(({ ready }) => ready === false)) {
        openingReadyForRoute = 'fallback';
        openingReason = playbackFailure ?? 'critical-resource-error';
      }
      if (critical.eyePlayback.ready || openingReadyForRoute) warmNextScreens();
      if (!outcome && openingReadyForRoute && (nextScreenWaitElapsed || nextScreens.every(item => item.done))) {
        finish(openingReadyForRoute, openingReason);
      }
    }
    scheduleCount();
  }

  function update(time) {
    countFrame = undefined;
    if (document.hidden || progress === 100) return;
    checkDeadline();
    const elapsed = Math.min(time - (previousTime ?? time), MAX_FRAME_STEP);
    previousTime = time;
    // Smooth only the progress unlocked by resources or an explicit fallback.
    const readyWeight = criticalResources.reduce((total, { ready, weight }) => total + (ready ? weight : 0), 0);
    const target = outcome ? 100 : Math.min(99, readyWeight * 0.6 + 20 * nextScreens.reduce((sum, item) => sum + item.fraction, 0));
    progress = Math.min(target, progress + elapsed * 100 / COUNT_SMOOTHING_DURATION);

    const next = Math.floor(progress);
    if (next !== displayed) {
      displayed = next;
      for (const indicator of indicators) indicator.textContent = next + '%';
    }

    if (progress === 100) {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      markOpening('100-percent');
      setTimeout(reveal, COMPLETED_VALUE_HOLD);
    } else if (progress < target) {
      scheduleCount();
    } else {
      previousTime = undefined;
    }
  }

  const deadline = setTimeout(checkDeadline, CRITICAL_RESOURCE_TIMEOUT);
  document.addEventListener('visibilitychange', onVisibilityChange);

  function checkAssets() {
    if (critical.fonts.ready && critical.logo.ready) markOpening('critical-assets-ready');
    checkReadiness();
  }

  Promise.all([
    document.fonts.load('500 14px "General Sans"', '0123456789%Scroll \u21B4'),
    document.fonts.load('600 14px "General Sans"', 'MENU'),
  ]).then(
    (faces) => { critical.fonts.ready = faces.every((loaded) => loaded.length > 0); },
    () => { critical.fonts.ready = false; }
  ).then(checkAssets);
  logo.decode().then(
    () => { critical.logo.ready = true; },
    () => { critical.logo.ready = false; }
  ).then(checkAssets);
  poster.decode().catch(() => {}).then(() => {
    posterSettled = true;
    checkReadiness();
  });

  watchEyePlayback(video, {
    onFirstFrame() {
      critical.eyeFirstFrame.ready = true;
      checkReadiness();
    },
    onPlaying() {
      critical.eyeFirstFrame.ready = critical.eyePlayback.ready = true;
      hero.dataset.eyePlaying = '';
      markOpening('eye-playing');
      checkReadiness();
    },
    onFailure(reason) {
      playbackFailure = reason;
      if (!critical.eyePlayback.ready) critical.eyePlayback.ready = false;
      markOpening('eye-playback-failed', { reason });
      checkReadiness();
    },
  });

  if (reducedMotion) {
    hero.dataset.heroIntro = 'revealed';
    markOpening('interface-revealed', { reducedMotion: true });
  } else {
    scheduleCount();
  }

  return openingReady;
}
