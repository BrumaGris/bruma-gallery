const SCROLL_KEYS = new Set([
  'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'PageUp', 'PageDown', ' ', 'Home', 'End',
]);
const WHEEL_QUIET_TIME = 160;

export function lockOpeningScroll() {
  const root = document.documentElement;
  const previousRestoration = root.dataset.openingScrollRestoration ?? history.scrollRestoration;
  delete root.dataset.openingScrollRestoration;
  const input = new AbortController();
  const options = { capture: true, signal: input.signal };
  const keys = new Set();
  const touches = new Set();
  let locked = true;
  let lastWheel = -Infinity;
  let wheelTimer;

  root.dataset.openingScrollLock = 'active';
  history.scrollRestoration = 'manual';

  function keepPosition() {
    if (window.scrollY || window.scrollX) window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
  }

  function disposeIfIdle() {
    if (!locked && !wheelTimer && !keys.size && !touches.size) input.abort();
  }

  function waitForWheelEnd() {
    clearTimeout(wheelTimer);
    const remaining = WHEEL_QUIET_TIME - (performance.now() - lastWheel);
    wheelTimer = remaining > 0 ? setTimeout(waitForWheelEnd, remaining) : undefined;
    disposeIfIdle();
  }

  function onWheel(event) {
    if (event.ctrlKey || (!locked && !wheelTimer)) return;
    event.preventDefault();
    lastWheel = performance.now();
    if (!locked) waitForWheelEnd();
  }

  function onKeyDown(event) {
    if (!SCROLL_KEYS.has(event.key) || event.altKey || event.ctrlKey || event.metaKey) return;
    if (locked) {
      const target = event.target;
      if (target instanceof HTMLElement && (target.isContentEditable
        || target.closest('input, textarea, select')
        || (event.key === ' ' && target.closest('button, summary, [role="button"]')))) return;
      keys.add(event.code || event.key);
    } else if (!keys.has(event.code || event.key) || !event.repeat) {
      keys.delete(event.code || event.key);
      disposeIfIdle();
      return;
    }
    event.preventDefault();
  }

  function onKeyUp(event) {
    keys.delete(event.code || event.key);
    disposeIfIdle();
  }

  function onTouchStart(event) {
    if (locked) for (const touch of event.changedTouches) touches.add(touch.identifier);
  }

  function onTouchMove(event) {
    if (event.touches.length === 1 && (locked || touches.has(event.touches[0].identifier))) {
      event.preventDefault();
    }
  }

  function onTouchEnd(event) {
    for (const touch of event.changedTouches) touches.delete(touch.identifier);
    disposeIfIdle();
  }

  window.addEventListener('scroll', keepPosition, { passive: true });
  window.addEventListener('wheel', onWheel, { ...options, passive: false });
  window.addEventListener('mousedown', (event) => {
    if (locked && event.button === 1 && !event.target.closest?.('a[href]')) event.preventDefault();
  }, options);
  window.addEventListener('keydown', onKeyDown, options);
  window.addEventListener('keyup', onKeyUp, options);
  window.addEventListener('touchstart', onTouchStart, { ...options, passive: true });
  window.addEventListener('touchmove', onTouchMove, { ...options, passive: false });
  window.addEventListener('touchend', onTouchEnd, options);
  window.addEventListener('touchcancel', onTouchEnd, options);
  window.addEventListener('blur', () => {
    keys.clear();
    touches.clear();
    disposeIfIdle();
  }, options);

  keepPosition();
  return function unlock() {
    if (!locked) return;
    locked = false;
    keepPosition();
    window.removeEventListener('scroll', keepPosition);
    delete root.dataset.openingScrollLock;
    history.scrollRestoration = previousRestoration;
    waitForWheelEnd();
  };
}
