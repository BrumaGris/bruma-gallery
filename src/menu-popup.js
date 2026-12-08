import { bindScrambleHover, createTextScramble } from './text-scramble.js';
import { menuPopupMotion } from './menu-popup-motion-config.js';
import { pauseMedia, prepareMedia } from './media-loader.js';

const SCRAMBLE_DURATION = 450;
const ERA_LABEL_START_FRACTION = 0.3;
const NEXT_ERA_START_FRACTION = 0.25;
const SOCIAL_START_FRACTION = 0.3;

export function enableMenuPopup(trigger, dialog, playMenuLabel, navigateToEra) {
  const root = document.documentElement;
  const header = trigger.closest('.hero__header');
  const hero = header.closest('.hero');
  const mask = header.parentNode;
  const headerParent = mask.parentNode;
  const headerNext = mask.nextSibling;
  const home = header.querySelector('.hero__home');
  const logo = home.querySelector('.hero__logo');
  const buttonLabel = trigger.querySelector('.scramble').firstElementChild;
  const identity = dialog.querySelector('.menu-popup__identity');
  const panel = dialog.querySelector('.menu-popup__panel');
  const video = dialog.querySelector('.menu-popup__video');
  const source = video.querySelector('template');
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const renderTest = import.meta.env.DEV ? new URLSearchParams(location.search).get('menu-render-test') : null;
  const entering = new Set();
  const scrambles = [];
  const { duration, easing, overlayOpacity, textThreshold } = menuPopupMotion;
  let progress = 0;
  let target = 0;
  let frame;
  let updatedAt;
  let switchingLabel = false;
  let navigation;

  function setButtonLabel(label) {
    trigger.setAttribute('aria-label', label);
    buttonLabel.textContent = label.toLowerCase();
    switchingLabel = true;
    playMenuLabel({ onFinish: () => { switchingLabel = false; } });
  }

  bindScrambleHover(trigger, playMenuLabel, () =>
    !switchingLabel && (dialog.open ? target === 1 : hero.hasAttribute('data-scroll-visible')));

  function registerScramble(label, hoverTarget) {
    const play = createTextScramble(label, { duration: SCRAMBLE_DURATION });
    const item = { label, play };
    scrambles.push(item);
    if (hoverTarget) {
      bindScrambleHover(hoverTarget, play, () =>
        target === 1 && !dialog.hasAttribute('data-text-pending') && !entering.has(play));
    }
    return item;
  }

  const eras = Array.from(dialog.querySelectorAll('.menu-popup__era-button'), (button) =>
    Array.from(button.querySelectorAll('.scramble'), (label, index) =>
      registerScramble(label, index === 1 ? button : null))
  );
  const social = Array.from(dialog.querySelectorAll('.menu-popup__social a'), (link) =>
    registerScramble(link.querySelector('.scramble'), link)
  );

  function clearScrambles(hideWaiting = false) {
    for (const { label, play } of scrambles) {
      // Keep labels that have not appeared yet hidden during the exit.
      label.toggleAttribute('data-entry-waiting',
        hideWaiting && entering.has(play) && !label.lastElementChild.textContent);
      play.cancel();
    }
    entering.clear();
  }

  function playScramblesIn() {
    if (motion.matches) return;
    function start({ play }, delay) {
      entering.add(play);
      play({ delay, onFinish: () => entering.delete(play) });
    }

    const labelStep = SCRAMBLE_DURATION * ERA_LABEL_START_FRACTION;
    eras.filter(([{ label }]) => label.getClientRects().length).forEach((labels, eraIndex) => {
      const eraDuration = SCRAMBLE_DURATION + (labels.length - 1) * labelStep;
      const eraDelay = eraIndex * eraDuration * NEXT_ERA_START_FRACTION;
      labels.forEach((item, index) => start(item, eraDelay + index * labelStep));
    });
    social.filter(({ label }) => label.getClientRects().length).forEach((item, index) => {
      start(item, index * SCRAMBLE_DURATION * SOCIAL_START_FRACTION);
    });
  }

  function updatePlayback() {
    video.autoplay = !motion.matches;
    if (dialog.open) prepareMedia(video, { immediate: true, play: video.autoplay });
    else pauseMedia(video);
  }

  function prepareVideo() {
    if (!source.isConnected) return;
    video.autoplay = !motion.matches && dialog.open;
    prepareMedia(video, { immediate: true });
  }

  function warmUpVideo() {
    prepareVideo();
    if (motion.matches) return;

    function onAdvance() {
      if (!dialog.open && video.currentTime < 1 / 30) return;
      video.removeEventListener('timeupdate', onAdvance);
      if (dialog.open) return;
      video.pause();
      video.addEventListener('seeked', () => {
        if (dialog.open || video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) return;
        performance.mark('menu-render:video-prepared');
        console.info('[Menu Render ' + renderTest + '] Видео подготовлено. Можно открывать меню.');
      }, { once: true });
      video.currentTime = 0;
    }

    video.addEventListener('timeupdate', onAdvance);
    video.play().catch(() => video.removeEventListener('timeupdate', onAdvance));
  }

  function finishClose() {
    clearScrambles();
    headerParent.insertBefore(mask, headerNext);
    dialog.close();
    home.inert = false;
    delete dialog.dataset.pointerOpened;
    delete dialog.dataset.textPending;
    trigger.setAttribute('aria-expanded', 'false');
    pauseMedia(video);
    trigger.focus({ preventScroll: true });
    delete root.dataset.menuOpen;
    delete root.dataset.headerDeparting;
    root.style.removeProperty('--menu-header-offset');
    root.style.removeProperty('--menu-header-transform');
  }

  function renderPanel() {
    const position = easing(progress);
    dialog.style.setProperty('--menu-panel-offset', (1 - position) * 100 + '%');
    dialog.style.setProperty('--menu-overlay-opacity', position * overlayOpacity);
    if (target === 1 && position >= textThreshold && dialog.hasAttribute('data-text-pending')) {
      delete dialog.dataset.textPending;
      playScramblesIn();
    }
    if (progress === 0 && target === 0) finishClose();
  }

  function advancePanel(now) {
    frame = undefined;
    const step = Math.max(0, now - updatedAt) / duration;
    updatedAt = now;
    progress = target === 1 ? Math.min(1, progress + step) : Math.max(0, progress - step);
    renderPanel();
    if (progress !== target) frame = requestAnimationFrame(advancePanel);
  }

  function setPanelTarget(next) {
    target = next;
    if (motion.matches) {
      cancelAnimationFrame(frame);
      frame = undefined;
      progress = target;
      delete dialog.dataset.textPending;
      renderPanel();
    } else {
      updatedAt = performance.now();
      if (frame === undefined) frame = requestAnimationFrame(advancePanel);
    }
  }

  function closeMenu() {
    if (target === 0) return;
    navigation?.request.abort();
    clearScrambles(true);
    setButtonLabel('MENU');
    setPanelTarget(0);
  }

  trigger.addEventListener('click', (event) => {
    dialog.toggleAttribute('data-pointer-opened', event.detail > 0);
    if (target === 1) {
      closeMenu();
      return;
    }

    clearScrambles();
    dialog.toggleAttribute('data-text-pending', !motion.matches);
    setButtonLabel('CLOSE');
    if (!dialog.open) {
      // Capture the current scroll reveal offset before moving the header to the top layer.
      const headerOffset = logo.getBoundingClientRect().bottom > 0 ? header.getBoundingClientRect().top : 0;
      root.style.setProperty('--menu-header-offset', headerOffset + 'px');
      if (renderTest === 'C' && headerOffset === 0) root.style.setProperty('--menu-header-transform', 'none');
      root.dataset.menuOpen = '';
      header.inert = false;
      identity.append(mask);
      trigger.setAttribute('aria-expanded', 'true');
      dialog.showModal();
      trigger.focus({ preventScroll: true });
      panel.scrollTop = 0;
    }
    prepareVideo();
    updatePlayback();
    setPanelTarget(1);
  });

  dialog.addEventListener('click', async (event) => {
    const button = event.target.closest('[data-era-target]');
    if (!button || target === 0 || !navigateToEra) return;
    navigation?.request.abort();
    const request = new AbortController();
    navigation = { request, button };
    button.setAttribute('aria-busy', 'true');
    try {
      if (await navigateToEra(button.dataset.eraTarget, request.signal) && !request.signal.aborted) {
        closeMenu();
      }
    } finally {
      if (navigation?.request === request) navigation = undefined;
      if (!navigation || navigation.button !== button) button.removeAttribute('aria-busy');
    }
  });
  home.addEventListener('click', async (event) => {
    if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    navigation?.request.abort();
    if (await navigateToEra('opening', new AbortController().signal) && dialog.open) closeMenu();
  }, true);
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault();
    closeMenu();
  });
  dialog.addEventListener('keydown', (event) => {
    if (event.key === 'Tab') delete dialog.dataset.pointerOpened;
  });
  motion.addEventListener('change', () => {
    if (motion.matches && dialog.open) {
      clearScrambles();
      setPanelTarget(target);
    }
    updatePlayback();
  });
  trigger.disabled = false;
  // Initialization runs after Opening has released the page and enabled the menu.
  if (renderTest === 'B' || renderTest === 'C') warmUpVideo();
}
