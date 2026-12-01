import { createTextScramble } from './text-scramble.js';
import { watchOpeningScroll } from './opening-scroll.js';

const LOADING_LIMIT = 90;
const COUNT_DURATION = 1800;
const MAX_FRAME_STEP = 40;
const CRITICAL_RESOURCE_TIMEOUT = 7000;
const COMPLETED_VALUE_HOLD = 120;
const MENU_SCRAMBLE_DURATION = 450;
const SCROLL_SCRAMBLE_DURATION = 650;

async function waitForCriticalResources(video, logo) {
  const deadline = AbortSignal.timeout(CRITICAL_RESOURCE_TIMEOUT);
  const timedOut = new Promise((resolve) => {
    deadline.addEventListener('abort', resolve, { once: true });
  });
  const firstFrame = new Promise((resolve) => {
    if (video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA || video.error) {
      resolve();
      return;
    }

    video.addEventListener('loadeddata', resolve, { once: true, signal: deadline });
    video.addEventListener('error', resolve, { once: true, signal: deadline });
  });

  await Promise.race([
    Promise.allSettled([
      firstFrame,
      logo.decode(),
      document.fonts.load('500 14px "General Sans"', '0123456789%Scroll ↴'),
      document.fonts.load('600 14px "General Sans"', 'MENU'),
    ]),
    timedOut,
  ]);
}

export function playHeroIntro(hero) {
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const playScroll = createTextScramble(hero.querySelector('[data-scramble="scroll"]'), {
    duration: SCROLL_SCRAMBLE_DURATION,
  });
  const hideScroll = () => { hero.dataset.scrollDismissed = ''; };
  watchOpeningScroll(hero, () => {
    if ('scrollVisible' in hero.dataset) {
      playScroll({ direction: 'out', onFinish: hideScroll });
    } else {
      hideScroll();
    }
  });

  if (reducedMotion.matches) {
    hero.dataset.heroIntro = 'revealed';
    hero.dataset.scrollVisible = '';
    return;
  }

  const menu = hero.querySelector('.hero__menu');
  const playMenu = createTextScramble(menu.querySelector('[data-scramble="menu"]'), {
    duration: MENU_SCRAMBLE_DURATION,
  });
  const hover = matchMedia('(any-hover: hover) and (any-pointer: fine)');
  menu.addEventListener('pointerenter', (event) => {
    if (hover.matches && event.pointerType !== 'touch' && 'scrollVisible' in hero.dataset) {
      playMenu();
    }
  });

  const indicators = hero.querySelectorAll('.hero__progress span');
  const video = hero.querySelector('.hero__eye');
  const logo = hero.querySelector('.hero__logo');
  let canComplete = false;
  let previousTime;
  let progress = 0;
  let displayed = 0;

  waitForCriticalResources(video, logo).then(() => {
    canComplete = true;
  });

  // This is a staged intro cue. Resource readiness gates completion, not the count.
  function update(time) {
    const elapsed = Math.min(time - (previousTime ?? time), MAX_FRAME_STEP);
    previousTime = time;
    const target = canComplete ? 100 : LOADING_LIMIT;
    progress = Math.min(target, progress + elapsed * 100 / COUNT_DURATION);

    const next = Math.floor(progress);
    if (next !== displayed) {
      displayed = next;
      for (const indicator of indicators) {
        indicator.textContent = `${displayed}%`;
      }
    }

    if (progress < 100) {
      requestAnimationFrame(update);
      return;
    }

    setTimeout(async () => {
      hero.dataset.heroIntro = 'revealed';
      const menuFade = menu.getAnimations().find((animation) =>
        animation.transitionProperty === 'opacity'
      );
      await menuFade?.finished.catch(() => {});
      if (!('scrollDismissed' in hero.dataset)) playScroll();
      hero.dataset.scrollVisible = '';
    }, COMPLETED_VALUE_HOLD);
  }

  requestAnimationFrame(update);
}
