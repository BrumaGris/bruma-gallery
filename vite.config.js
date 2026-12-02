import { defineConfig } from 'vite';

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

export default defineConfig(({ command, isPreview }) => ({
  base: command === 'build' || isPreview ? '/bruma-gallery/' : '/',
  plugins: [noStoreDevDocuments()],
}));
