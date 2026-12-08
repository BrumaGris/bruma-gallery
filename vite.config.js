import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';

function noStoreDevDocuments() {
  return {
    name: 'bruma-no-store-dev-documents',
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        const path = request.url.split('?')[0];
        if (path === '/' || path === '/@vite/client' || /\.(html|[cm]?js|css)$/.test(path)) {
          delete request.headers['if-none-match'];
          delete request.headers['if-modified-since'];
          const writeHead = response.writeHead;
          response.writeHead = function (...args) {
            this.setHeader('Cache-Control', 'no-store');
            return writeHead.apply(this, args);
          };
        }
        next();
      });
    },
  };
}

const demos = {
  'spatial-rift': { folder: 'interlude-playground', repo: 'bruma-playground' },
  'cube-motion': { folder: 'cube-playground', repo: 'bruma-cube-playground' },
};

export default defineConfig(({ command, isPreview, mode }) => {
  const demo = demos[mode];
  return {
    base: command === 'build' || isPreview ? '/' + (demo?.repo ?? 'bruma-gallery') + '/' : '/',
    plugins: [noStoreDevDocuments()],
    ...(command === 'serve' && !isPreview ? {
      server: { proxy: { '/motion-field/': 'http://127.0.0.1:5197', '/gallery-playground/': 'http://127.0.0.1:5199' } },
    } : {}),
    ...(demo ? {
      build: {
        copyPublicDir: false,
        rollupOptions: { input: fileURLToPath(new URL('./' + demo.folder + '/index.html', import.meta.url)) },
      },
    } : {}),
  };
});