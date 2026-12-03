const phase = { pixelSize: 80, fragmentation: 90, duration: 1120, depth: 3,
  randomness: 75, easing: 'sine', counterMotion: 50, playbackRate: 1.25 };

export const interludes = [42, 83].map((seed, index) => ({
  file: 'Interlude_0' + (index + 1) + '.mp4',
  opening: { ...phase, seed },
  closing: { ...phase, seed },
  pixelScale: 1,
}));
