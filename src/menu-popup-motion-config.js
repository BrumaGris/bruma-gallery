function easeInOutCubic(t) {
  return t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2;
}

export const menuPopupMotion = {
  duration: 1100,
  easing: easeInOutCubic,
  overlayOpacity: 1,
  textThreshold: 0.5,
};
