const control = {
  key: 'control', number: '03', title: 'Control',
  description: 'Control over composition and edits',
  dates: '2022 — 2023',
};

const precision = {
  key: 'precision', number: '04', title: 'Precision', mediaFirst: true,
  description: 'Legible text, consistent style and characters',
  dates: '2024 — 2025',
};

export const exhibits = [
  { title: 'Text-to-Image' },
  {
    era: control, number: 1, title: 'ControlNet',
    description: 'A pose or depth map supplied\nspatial guidance for a diffusion\nmodel generating a new image.',
  },
  {
    era: control, number: 2, title: 'Inpainting',
    description: 'Photoshop’s Generative Fill redrew\nthe area marked by a mask while\npreserving the surrounding pixels.',
  },
  {
    era: control, number: 3, title: 'Outpainting',
    description: 'Photoshop’s Generative Expand\nextended an existing scene by\nfilling the space beyond the frame.',
  },
  {
    era: precision, number: 1, title: 'Typography',
    description: 'Ideogram 2.0 rendered text more\nclearly within generated images,\nincluding on signs and posters.',
  },
  {
    era: precision, number: 2, title: 'Style Reference',
    description: 'A reference image supplied cues\nabout color, texture, and lighting\nfor a newly generated composition.',
  },
  {
    era: precision, number: 3, title: 'Character Reference',
    description: 'A reference image helped retain\na subject’s distinctive features\nacross new poses and settings.',
  },
];
