import { defineConfig, type Connect, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { createLiveApi } from './server/live-api.mjs';

/**
 * Live-Modus beim Entwickeln: dieselbe API wie im kleinen Server (server/live-server.mjs),
 * hier im Dev- und Preview-Server unter /api/live/*. Der Build bleibt davon unberührt.
 */
function liveApiDev(): Plugin {
  const api = createLiveApi();
  const attach = (middlewares: Connect.Server) => {
    middlewares.use((req, res, next) => {
      const url = req.url ?? '';
      if (!api.matches(url)) return next();
      const chunks: Buffer[] = [];
      let size = 0;
      let over = false;
      req.on('data', (c: Buffer) => {
        size += c.length;
        if (size > api.maxBytes) {
          over = true;
          chunks.length = 0;
          return;
        }
        chunks.push(c);
      });
      req.on('end', () => {
        const done = (r: { status: number; headers: Record<string, string>; body: string }) => {
          res.writeHead(r.status, r.headers);
          res.end(req.method === 'HEAD' ? undefined : r.body);
        };
        if (over) return done(api.tooLarge());
        api.handle(req.method ?? 'GET', url, req.headers, Buffer.concat(chunks).toString('utf8')).then(done, () => {
          res.statusCode = 500;
          res.end();
        });
      });
    });
  };
  return {
    name: 'jtfo-live-api-dev',
    configureServer(server) {
      attach(server.middlewares);
    },
    configurePreviewServer(server) {
      attach(server.middlewares);
    },
  };
}

// Feste Dateinamen + relative Basis: Der Build läuft von jedem Unterpfad und
// lässt sich unverändert als statische Seite (auch offline in der Halle) ausliefern.
export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss(), liveApiDev()],
  build: {
    assetsInlineLimit: 200_000, // Schriften als data:-URI ins CSS -> keine Fremd-Requests (DSGVO)
    cssCodeSplit: false,
    rollupOptions: {
      output: {
        entryFileNames: 'assets/app.js',
        chunkFileNames: 'assets/[name].js',
        assetFileNames: 'assets/app[extname]',
      },
    },
  },
  test: { environment: 'node', include: ['tests/**/*.test.ts'] },
});
