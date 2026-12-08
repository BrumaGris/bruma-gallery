import preset from './approved-motion.json';

const compact = matchMedia('(max-width:1023px), (pointer:coarse)');
const phone = matchMedia('(max-width:599px), (pointer:coarse) and (max-width:1023px) and (max-height:599px)');
const portrait = matchMedia('(orientation:portrait)');
const ipad = /iPad/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);

export function deviceProfile() {
  if (!ipad && phone.matches) return 'Mobile';
  if (!ipad && !compact.matches) return 'Desktop';
  return portrait.matches ? 'Tablet Portrait' : 'Tablet Landscape';
}

export function approvedMotion(profile = deviceProfile()) {
  return preset.profiles[profile];
}

export function footerTiming(v, easings, propagation) {
  const cardsStart=v.fold*(1-540/980*v.overlap);
  const textStart=cardsStart+v.cards*(1-170/520*v.overlap);
  return {lens:v.lens,fold:v.fold,cards:[cardsStart,cardsStart+v.cards],text:[textStart,textStart+v.text],
    total:Math.max(v.lens,v.fold,cardsStart+v.eye,cardsStart+v.cards,textStart+v.text),eye:v.eye,
    multiplier:v.duration, lensEase:easings[v.lensEase],cardsEase:easings[v.cardsEase],
    foldEase:v.foldEase==='propagation'?propagation:easings[v.foldEase]};
}
