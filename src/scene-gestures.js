const WHEEL_QUIET = 155;
const WHEEL_STEP = 30;
const TOUCH_STEP = 24;
const TOUCH_VERTICAL_RATIO = 0.5;
const DOWN_KEYS = new Set(['ArrowDown', 'PageDown', 'End']);
const UP_KEYS = new Set(['ArrowUp', 'PageUp', 'Home']);

export function watchSceneGestures(navigate, ownsDirection) {
  let wheelAt = -Infinity;
  let wheelDirection = 0;
  let wheelDistance = 0;
  let wheelConsumed = false;
  let wheelHandledDirection = 0;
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
    if (!continuing) {
      wheelConsumed = false;
      wheelHandledDirection = 0;
    }
    if (!continuing || direction !== wheelDirection) wheelDistance = 0;
    wheelAt = now;
    wheelDirection = direction;
    if (!wheelConsumed && !ownsDirection(direction)) return;

    event.preventDefault();
    wheelDistance += Math.abs(event.deltaY) * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? innerHeight : 1);
    if (wheelDistance >= WHEEL_STEP) {
      wheelDistance = 0;
      if (direction !== wheelHandledDirection && navigate(direction)) {
        wheelHandledDirection = direction;
        wheelConsumed = true;
      }
    }
  }, { passive: false });

  window.addEventListener('touchstart', (event) => {
    if (menuIsOpen() || event.touches.length !== 1) {
      touch = undefined;
      return;
    }
    const { identifier, clientX, clientY } = event.touches[0];
    touch = { identifier, x: clientX, y: clientY, handledDirection: 0, reserved: false };
  }, { passive: true });

  window.addEventListener('touchmove', (event) => {
    if (menuIsOpen() || !touch || event.defaultPrevented || event.touches.length !== 1) return;
    if (!event.cancelable) {
      touch = undefined;
      return;
    }
    const { identifier, clientX, clientY } = event.touches[0];
    if (identifier !== touch.identifier) return;
    const dy = touch.y - clientY;
    const dx = touch.x - clientX;
    const direction = Math.sign(dy);
    const verticalIntent = direction !== 0 && Math.abs(dy) >= Math.abs(dx) * TOUCH_VERTICAL_RATIO;
    if (!touch.reserved) {
      const owned = verticalIntent ? ownsDirection(direction) : ownsDirection(1) || ownsDirection(-1);
      if (!owned) {
        touch = undefined;
        return;
      }
      touch.reserved = true;
    }

    // Reserve the first ambiguous movement before WebKit locks the gesture to native panning.
    event.preventDefault();
    if (touch.handledDirection && dy * touch.handledDirection >= 0) {
      touch.x = clientX;
      touch.y = clientY;
      return;
    }
    if (verticalIntent && Math.abs(dy) >= TOUCH_STEP && navigate(direction)) {
      touch.handledDirection = direction;
      touch.x = clientX;
      touch.y = clientY;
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
