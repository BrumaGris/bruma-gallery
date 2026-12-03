import { copyFile, mkdir, rename, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { build } from 'vite';

const [mode, destination] = process.argv.slice(2);
const demos = {
  'spatial-rift': { folder: 'interlude-playground', videos: ['Interlude_01.mp4'] },
  'cube-motion': {
    folder: 'cube-playground',
    videos: ['03', '04'].flatMap(era => [1, 2, 3].map(index => 'Era_' + era + '_Slide_0' + index + '.mp4')),
  },
};

if (!Object.hasOwn(demos, mode) || !destination) {
  throw new Error('Usage: node scripts/build-playground.mjs <spatial-rift|cube-motion> <new-output-directory>');
}
const outDir = resolve(destination);
const { folder, videos } = demos[mode];
await mkdir(outDir);
await build({ mode, build: { outDir, emptyOutDir: false } });
await rename(join(outDir, folder, 'index.html'), join(outDir, 'index.html'));
const assets = {
  fonts: ['GeneralSans-Medium.woff2', 'GeneralSans-Semibold.woff2', 'GeneralSans-Variable.woff2'],
  images: ['favicon-light.png', 'logo-desktop.svg', 'logo-tablet.svg', 'logo-mobile.svg'],
  videos: ['Era_02_Slide_03.mp4', ...videos],
};
for (const [directory, files] of Object.entries(assets)) {
  await mkdir(join(outDir, directory));
  await Promise.all(files.map(file => copyFile(join('public', directory, file), join(outDir, directory, file))));
}
await writeFile(join(outDir, '.nojekyll'), '');
