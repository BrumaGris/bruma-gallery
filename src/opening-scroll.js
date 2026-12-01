const HEADER_SCROLL_THRESHOLD = 8;

export function watchOpeningScroll(hero, onFirstScrollDown) {
  let previousY = Math.max(0, window.scrollY);
  let anchorY = previousY;
  let headerHidden = false;
  let dismissed = false;
  let framePending = false;

  function update() {
    framePending = false;
    const y = Math.max(0, window.scrollY);
    if (!dismissed && y > previousY) {
      dismissed = true;
      onFirstScrollDown();
    }
    previousY = y;

    anchorY = headerHidden ? Math.max(anchorY, y) : Math.min(anchorY, y);
    if (y === 0 || (headerHidden && anchorY - y >= HEADER_SCROLL_THRESHOLD)) {
      headerHidden = false;
      anchorY = y;
    } else if (!headerHidden && y - anchorY >= HEADER_SCROLL_THRESHOLD) {
      headerHidden = true;
      anchorY = y;
    }
    hero.toggleAttribute('data-header-hidden', headerHidden);
  }

  window.addEventListener('scroll', () => {
    if (framePending) return;
    framePending = true;
    requestAnimationFrame(update);
  }, { passive: true });
}
