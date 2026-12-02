import { phaseAt } from './scene-motion-config.js';

export function measureExhibitEntry(media, clearance, destination = media.getBoundingClientRect()) {
  const axis = getComputedStyle(media).getPropertyValue('--exhibit-entry-axis').trim() === 'x' ? 'X' : 'Y';
  const viewport = window.visualViewport;
  const edge = axis === 'X'
    ? (viewport ? viewport.offsetLeft + viewport.width : innerWidth) - destination.left
    : (viewport ? viewport.offsetTop + viewport.height : innerHeight) - destination.top;
  return { axis, travel: Math.max(clearance, edge + clearance) };
}

export function renderExhibitMedia(lower, upper, time, { axis, travel }, { outgoing, incoming }) {
  const fade = phaseAt(time, outgoing);
  const enter = phaseAt(time, incoming);
  lower.style.transform = 'scale(' + (1 + (outgoing.scale - 1) * fade) + ')';
  lower.style.opacity = 1 + (outgoing.opacity - 1) * fade;
  upper.style.transform = 'translate' + axis + '(' + (travel * (1 - enter)) + 'px)';
}

export function clearExhibitMedia(video) {
  video.style.removeProperty('opacity');
  video.style.removeProperty('transform');
  video.style.removeProperty('z-index');
}
