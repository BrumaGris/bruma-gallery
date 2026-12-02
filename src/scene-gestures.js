const WHEEL_QUIET = 155;
const WHEEL_STEP = 30;
const TOUCH_STEP = 24;
const DOWN_KEYS = new Set(['ArrowDown', 'PageDown', 'End']);
const UP_KEYS = new Set(['ArrowUp', 'PageUp', 'Home']);

export function watchSceneGestures(navigate, ownsDirection) {
  let wheelAt = -Infinity;
  let wheelDirection = 0;
  let wheelDistance = 0;
  let wheelConsumed = false;
  let touch;
  const menuIsOpen = () => document.documentElement.hasAttribute('data-menu-open');

  window.addEventListener('wheel', (event) => {
    if (menuIsOpen()) {
      wheelAt = -Infinity;
      return;
    }
    if (event.defaultPrevented || event.ctrlKey || event.metaKey
      || Math.abs(event.deltaX) >= Math.abs(event.deltaY)) return;
    const now = performance.now();
    const direction = Math.sign(event.deltaY);
    const continuing = now - wheelAt < WHEEL_QUIET;
    if (!continuing) wheelConsumed = false;
    if (!continuing || direction !== wheelDirection) wheelDistance = 0;
    wheelAt = now;
    wheelDirection = direction;
    if (!wheelConsumed && !ownsDirection(direction)) return;

    event.preventDefault();
    wheelDistance += Math.abs(event.deltaY) * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? innerHeight : 1);
    if (wheelDistance >= WHEEL_STEP) {
      wheelDistance = 0;
      wheelConsumed = navigate(direction) || wheelConsumed;
    }
  }, { passive: false });

  window.addEventListener('touchstart', (event) => {
    if (menuIsOpen() || event.touches.length !== 1) {
      touch = undefined;
      return;
    }
    const { identifier, clientX, clientY } = event.touches[0];
    touch = { identifier, x: clientX, y: clientY, distance: 0, direction: 0, consumed: false };
  }, { passive: true });

  window.addEventListener('touchmove', (event) => {
    if (menuIsOpen() || !touch || event.defaultPrevented || event.touches.length !== 1 || !event.cancelable) return;
    const { identifier, clientX, clientY } = event.touches[0];
    if (identifier !== touch.identifier) return;
    const dy = touch.y - clientY;
    const dx = touch.x - clientX;
    touch.x = clientX;
    touch.y = clientY;
    if (!dy || (!touch.consumed && Math.abs(dx) >= Math.abs(dy))) return;
    const direction = Math.sign(dy);
    if (!touch.consumed && !ownsDirection(direction)) return;

    // Cancel the first owned movement, before WebKit commits the swipe to native scrolling.
    event.preventDefault();
    if (direction !== touch.direction) touch.distance = 0;
    touch.direction = direction;
    touch.distance += Math.abs(dy);
    if (touch.distance >= TOUCH_STEP) {
      touch.distance = 0;
      touch.consumed = navigate(direction) || touch.consumed;
    }
  }, { passive: false });

  function endTouch() { touch = undefined; }
  window.addEventListener('touchend', endTouch, { passive: true });
  window.addEventListener('touchcancel', endTouch, { passive: true });

  window.addEventListener('keydown', (event) => {
    if (menuIsOpen() || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.target.closest?.('input, textarea, select, [contenteditable], [role="textbox"]')) return;
    if (event.key === ' ' && event.target.closest?.('button, summary, [role="button"]')) return;
    const direction = DOWN_KEYS.has(event.key) ? 1 : UP_KEYS.has(event.key) ? -1
      : event.key === ' ' ? (event.shiftKey ? -1 : 1) : 0;
    if (!direction || !ownsDirection(direction)) return;
    event.preventDefault();
    if (!event.repeat) navigate(direction);
  });
}
