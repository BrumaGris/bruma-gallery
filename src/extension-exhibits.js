const control = {
  key: 'control', number: '03', title: 'Control',
  description: 'People begin to shape structure and edit results',
  dates: '2022 — 2023',
};

const precision = {
  key: 'precision', number: '04', title: 'Precision', mediaFirst: true,
  description: 'Models follow creative intent more accurately',
  dates: '2024 — 2025',
};

export const exhibits = [
  { title: 'Text-to-Image' },
  {
    era: control, number: 1, title: 'ControlNet',
    description: 'Give the model a pose or depth map to guide a new image. Control the composition without describing every detail in words.',
  },
  {
    era: control, number: 2, title: 'Inpainting',
    description: 'From mask to edit. Select an area with a mask, then describe what should appear there. The model fills the selected area while preserving the rest of the image.',
  },
  {
    era: control, number: 3, title: 'Outpainting',
    description: 'Beyond the frame. Extend an image beyond its original borders. The model fills the new space with details that fit the existing scene.',
  },
  {
    era: precision, number: 1, title: 'Typography',
    description: 'From shapes to readable words. Models learn to render text more accurately. Posters, signs, and labels can finally say what you intended.',
  },
  {
    era: precision, number: 2, title: 'Style Reference',
    description: 'From description to visual reference. Give the model an image, and it can carry its colors, textures, and overall style into something new.',
  },
  {
    era: precision, number: 3, title: 'Character Reference',
    description: 'One character, many images. Use a reference to keep a character recognizable. The surroundings can change while the character stays the same.',
  },
];
