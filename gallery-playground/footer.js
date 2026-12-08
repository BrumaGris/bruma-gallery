import { createFooterMotion } from './footer-motion.js';

const wheelPause = 180;
const wheelThreshold = 30;
const swipeThreshold = 24;
const backKeys = ['ArrowUp', 'ArrowLeft', 'PageUp'];

function dominantDelta(x, y) {
  return Math.abs(x) > Math.abs(y) ? x : y;
}

export function createFooterRoute({ footer, gallery, overlays, atGalleryEnd, restoreGalleryEnd, stopGallery, schedule, reduced }) {
  let lastWheelAt = -Infinity;
  let wheelDistance = 0;
  let wheelArmed = false;
  let wheelIntent = 0;
  let photosWarmed = false;
  let suppressWheelTail = false;
  let touchOrigin;
  let motionSwipe;
  const motion = createFooterMotion(footer, gallery, reduced, schedule, setOpen);

  function warm() {
    if (photosWarmed) return;
    photosWarmed = true;
    for (const image of footer.querySelectorAll('img[data-era]')) image.loading = 'eager';
  }

  function play(open) {
    if (open) warm();
    if (reduced.matches && !motion.moving) {
      setOpen(open);
      return;
    }
    if (!motion.moving) {
      stopGallery();
      footer.hidden = false;
      footer.inert = true;
      if (open) footer.scrollTop = 0;
      gallery.inert = false;
      gallery.focus({ preventScroll: true });
      for (const overlay of overlays) overlay.inert = true;
    }
    motion.play(open ? 1 : -1);
  }

  function setOpen(open) {
    touchOrigin = undefined;
    gallery.inert = open;
    footer.inert = !open;
    for (const overlay of overlays) overlay.inert = open;
    if (!open) restoreGalleryEnd();
    footer.hidden = !open;
    if (open) footer.scrollTop = 0;
    (open ? footer : gallery).focus({ preventScroll: true });
  }

  function wheel(event, delta, atEdge, direction) {
    if (event.timeStamp - lastWheelAt >= wheelPause) {
      suppressWheelTail = false;
      wheelArmed = atEdge && delta * direction > 0;
      wheelIntent = direction;
      wheelDistance = 0;
    }
    lastWheelAt = event.timeStamp;
    if (suppressWheelTail) return true;
    if (!atEdge || direction !== wheelIntent || delta * direction <= 0) wheelArmed = false;
    if (!wheelArmed) return false;
    wheelDistance += delta * direction;
    if (wheelDistance >= wheelThreshold) {
      wheelArmed = false;
      suppressWheelTail = true;
      play(direction > 0);
    }
    return true;
  }

  footer.addEventListener('wheel', (event) => {
    if (event.ctrlKey) return;
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? footer.clientHeight : 1;
    const delta = dominantDelta(event.deltaX, event.deltaY) * unit;
    if (wheel(event, delta, footer.scrollTop <= 0, -1)) event.preventDefault();
  }, { passive: false });

  footer.addEventListener('keydown', (event) => {
    if (footer.scrollTop > 0 || !backKeys.includes(event.key) ||
      event.altKey || event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    if (!event.repeat) play(false);
  });

  footer.addEventListener('touchstart', (event) => {
    touchOrigin = footer.scrollTop <= 0 && event.touches.length === 1 ? event.touches[0] : undefined;
  }, { passive: true });

  footer.addEventListener('touchcancel', () => { touchOrigin = undefined; }, { passive: true });
  footer.addEventListener('touchend', (event) => {
    const origin = touchOrigin;
    touchOrigin = undefined;
    if (!origin || event.touches.length || footer.scrollTop > 0) return;
    const touch = event.changedTouches[0];
    if (dominantDelta(touch.clientX - origin.clientX, touch.clientY - origin.clientY) >= swipeThreshold) {
      play(false);
    }
  }, { passive: true });

  gallery.addEventListener('pointerdown', (event) => {
    if (!motion.moving || !event.isPrimary || event.button !== 0) return;
    motionSwipe = { id: event.pointerId, x: event.clientX, y: event.clientY };
    gallery.setPointerCapture(event.pointerId);
    event.stopImmediatePropagation();
  });
  gallery.addEventListener('pointerup', (event) => {
    if (motionSwipe?.id !== event.pointerId) return;
    const delta = dominantDelta(motionSwipe.x - event.clientX, motionSwipe.y - event.clientY);
    motionSwipe = undefined;
    if (Math.abs(delta) >= swipeThreshold && motion.moving) play(delta > 0);
  });
  gallery.addEventListener('lostpointercapture', (event) => {
    if (motionSwipe?.id === event.pointerId) motionSwipe = undefined;
  });

  return {
    warm,
    open: () => play(true),
    openFromWheel() {
      suppressWheelTail = true;
      wheelArmed = false;
      play(true);
    },
    openImmediately: () => setOpen(true),
    get moving() { return motion.moving; },
    step: (delta) => motion.step(delta),
    galleryWheel(event, delta) {
      if (motion.moving) {
        wheel(event, delta, true, Math.sign(delta));
        return true;
      }
      return wheel(event, delta, atGalleryEnd(), 1);
    },
    galleryKey(event, forward, backward) {
      if (motion.moving) {
        event.preventDefault();
        if (!event.repeat && (forward || backward)) play(forward);
        return true;
      }
      if (!forward || !atGalleryEnd()) return false;
      event.preventDefault();
      if (!event.repeat) play(true);
      return true;
    },
    pointerOrigin: (event) => atGalleryEnd() ? { x: event.clientX, y: event.clientY } : null,
    forwardSwipe: (origin, event, threshold = swipeThreshold) =>
      origin && dominantDelta(origin.x - event.clientX, origin.y - event.clientY) >= threshold,
  };
}
