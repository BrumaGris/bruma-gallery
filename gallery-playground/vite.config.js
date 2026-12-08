import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';

const productModule = 'virtual:bruma-product';
const productSource = fileURLToPath(new URL('../index.html', import.meta.url));

function productMarkup() {
  return {
    name: 'bruma-playground-product',
    resolveId(id) { return id === productModule ? '\0' + id : null; },
    load(id) {
      if (id !== '\0' + productModule) return null;
      this.addWatchFile(productSource);
      const html = readFileSync(productSource, 'utf8');
      const section = html.match(/<section\b(?=[^>]*\bid="era-05")[^>]*>[\s\S]*?<\/section>/)?.[0];
      if (!section) this.error('The production PRODUCT section could not be found.');
      return 'export default ' + JSON.stringify(section);
    },
  };
}

export default defineConfig({
  root: fileURLToPath(new URL('.', import.meta.url)),
  base: '/gallery-playground/',
  plugins: [productMarkup()],
  server: { host: '127.0.0.1', port: 5198, strictPort: true },
});
