import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const require = createRequire(path.join(root, 'frontend/package.json'));
const { createServer } = await import(pathToFileURL(require.resolve('vite')).href);
const entry = '/@fs/' + path.join(root, 'scripts/qa/venue-event-news/preview.tsx');
const server = await createServer({
  root: path.join(root, 'frontend'),
  configFile: path.join(root, 'frontend/vite.config.ts'),
  server: { host: '127.0.0.1', port: Number(process.env.NEWS_QA_PORT || 5417), strictPort: true, fs: { allow: [root] } },
  plugins: [{
    name: 'isolated-news-preview',
    configureServer(vite) {
      vite.middlewares.use('/news-preview', async (_request, response) => {
        const html = await vite.transformIndexHtml('/news-preview', `<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1.0"></head><body><div id="root"></div><script type="module" src="${entry}"></script></body></html>`);
        response.setHeader('Content-Type', 'text/html');
        response.end(html);
      });
    },
  }],
});
await server.listen();
server.printUrls();
