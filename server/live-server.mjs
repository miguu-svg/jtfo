#!/usr/bin/env node
/**
 * Kleiner Server für den Live-Modus – ohne Abhängigkeiten, nur Node (ab Version 18).
 *
 *   node server/live-server.mjs [--port 8787] [--dir dist] [--data live-data.json] [--host 0.0.0.0]
 *
 * Er liefert die gebaute App aus und reicht den Turnierstand an Handys weiter.
 * Gedacht für den Laptop der Turnierleitung: Handys im selben WLAN scannen den QR-Code.
 */
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { createReadStream, existsSync, statSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createLiveApi } from './live-api.mjs';

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.pdf': 'application/pdf',
  '.txt': 'text/plain; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
};

const SECURITY = { 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer' };
/** Ab hier wird eine übergroße Anfrage nicht mehr zu Ende gelesen, sondern getrennt. */
const HARD_CAP = 4 * 1024 * 1024;

/** Alle IPv4-Adressen der Netzwerkkarten außer Loopback. */
export function lanAddresses() {
  /** @type {string[]} */
  const out = [];
  for (const list of Object.values(os.networkInterfaces())) {
    for (const a of list ?? []) {
      if (a.family === 'IPv4' && !a.internal) out.push(a.address);
    }
  }
  return out;
}

/**
 * Löst einen Anfragepfad sicher innerhalb des Ordners auf.
 * @returns {{ file: string } | { status: number }}
 */
export function resolveStatic(/** @type {string} */ root, /** @type {string} */ rawUrl) {
  const q = rawUrl.indexOf('?');
  const rawPath = (q >= 0 ? rawUrl.slice(0, q) : rawUrl).split('#')[0];
  let decoded;
  try {
    decoded = decodeURIComponent(rawPath);
  } catch {
    return { status: 400 };
  }
  if (!decoded.startsWith('/') || decoded.includes('\0')) return { status: 400 };
  // jeder Versuch, mit ".." nach oben zu steigen, wird abgewiesen – auch kodiert oder mit Backslash
  if (decoded.split(/[\\/]/).some((seg) => seg === '..')) return { status: 400 };
  const rel = decoded.endsWith('/') ? `${decoded}index.html` : decoded;
  const file = path.resolve(root, `.${rel}`);
  if (file !== root && !file.startsWith(root + path.sep)) return { status: 400 };
  return { file };
}

/**
 * @param {{ port?: number, host?: string, dir?: string, data?: string, quiet?: boolean, api?: import('./live-api.mjs').LiveApiOptions }} [options]
 * @returns {Promise<{ server: http.Server, port: number, host: string, urls: string[], api: ReturnType<typeof createLiveApi>, close: () => Promise<void> }>}
 */
export function startLiveServer(options = {}) {
  const host = options.host ?? '0.0.0.0';
  const root = path.resolve(options.dir ?? 'dist');
  if (!existsSync(path.join(root, 'index.html'))) {
    return Promise.reject(Object.assign(new Error(`Im Ordner „${root}“ liegt keine gebaute App. Bitte zuerst \`npm run build\` ausführen.`), { code: 'NO_DIST' }));
  }
  const api = createLiveApi({ ...(options.api ?? {}), dataFile: options.data ?? options.api?.dataFile });

  const server = http.createServer((req, res) => {
    const url = req.url ?? '/';
    const send = (/** @type {number} */ status, /** @type {Record<string, string>} */ headers, /** @type {string} */ body = '') => {
      res.writeHead(status, { ...SECURITY, ...headers });
      res.end(req.method === 'HEAD' ? undefined : body);
    };

    // ---------------------------------------------------------------- API
    if (api.matches(url)) {
      /** @type {Buffer[]} */
      const chunks = [];
      let size = 0;
      let over = false;
      req.on('data', (c) => {
        size += c.length;
        if (size > api.maxBytes) {
          // Zu groß: nichts mehr merken, aber zu Ende lesen, damit die Absage sauber ankommt.
          over = true;
          chunks.length = 0;
          if (size > HARD_CAP) req.destroy();
          return;
        }
        chunks.push(c);
      });
      req.on('end', () => {
        if (over) {
          const r = api.tooLarge();
          return send(r.status, { ...r.headers, connection: 'close' }, r.body);
        }
        api
          .handle(req.method ?? 'GET', url, req.headers, Buffer.concat(chunks).toString('utf8'))
          .then((r) => send(r.status, r.headers, r.body))
          .catch(() => send(500, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }, JSON.stringify({ error: 'Der Live-Server hat einen Fehler.', code: 'server' })));
      });
      req.on('error', () => undefined);
      return;
    }

    // ---------------------------------------------------------------- Dateien der App
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      return send(405, { 'content-type': 'text/plain; charset=utf-8', allow: 'GET, HEAD' }, 'Nicht erlaubt.');
    }
    const r = resolveStatic(root, url);
    if ('status' in r) return send(r.status, { 'content-type': 'text/plain; charset=utf-8' }, 'Ungültige Adresse.');
    let st;
    try {
      st = statSync(r.file);
    } catch {
      st = null;
    }
    if (!st || !st.isFile()) return send(404, { 'content-type': 'text/plain; charset=utf-8' }, 'Nicht gefunden.');
    const type = TYPES[/** @type {keyof typeof TYPES} */ (path.extname(r.file).toLowerCase())] ?? 'application/octet-stream';
    res.writeHead(200, { ...SECURITY, 'content-type': type, 'content-length': String(st.size), 'cache-control': 'no-cache' });
    if (req.method === 'HEAD') return res.end();
    createReadStream(r.file)
      .on('error', () => res.destroy())
      .pipe(res);
  });

  return new Promise((resolve, reject) => {
    server.once('error', (err) => {
      const e = /** @type {NodeJS.ErrnoException} */ (err);
      if (e.code === 'EADDRINUSE') reject(Object.assign(new Error(`Port ${options.port ?? 8787} ist schon belegt. Starte mit einem anderen, z. B. --port 8788.`), { code: e.code }));
      else reject(err);
    });
    server.listen(options.port ?? 8787, host, () => {
      const addr = server.address();
      const port = typeof addr === 'object' && addr ? addr.port : (options.port ?? 8787);
      const urls = lanAddresses().map((ip) => `http://${ip}:${port}/`);
      api.setUrls(urls);
      resolve({
        server,
        port,
        host,
        urls,
        api,
        close: () =>
          new Promise((done) => {
            api.flush();
            server.close(() => done());
            server.closeAllConnections?.();
          }),
      });
    });
  });
}

/* ------------------------------------------------------------------ */
/* Start von der Kommandozeile                                         */
/* ------------------------------------------------------------------ */

function parseArgs(/** @type {string[]} */ argv) {
  /** @type {{ port?: number, dir?: string, data?: string, host?: string, help?: boolean }} */
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const next = () => argv[++i];
    if (a === '--help' || a === '-h') out.help = true;
    else if (a === '--port' || a === '-p') out.port = Number(next());
    else if (a === '--dir') out.dir = next();
    else if (a === '--data') out.data = next();
    else if (a === '--host') out.host = next();
    else if (a.startsWith('--port=')) out.port = Number(a.slice(7));
    else if (a.startsWith('--dir=')) out.dir = a.slice(6);
    else if (a.startsWith('--data=')) out.data = a.slice(7);
    else if (a.startsWith('--host=')) out.host = a.slice(7);
  }
  return out;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    console.log('Aufruf: node server/live-server.mjs [--port 8787] [--dir dist] [--data live-data.json] [--host 0.0.0.0]');
    return;
  }
  if (args.port !== undefined && (!Number.isInteger(args.port) || args.port < 0 || args.port > 65535)) {
    console.error('Der Port muss eine Zahl zwischen 0 und 65535 sein.');
    process.exit(1);
  }
  const here = path.dirname(fileURLToPath(import.meta.url));
  const dir = args.dir ?? (existsSync(path.resolve('dist', 'index.html')) ? 'dist' : path.join(here, '..', 'dist'));
  let running;
  try {
    running = await startLiveServer({ port: args.port, host: args.host, dir, data: args.data });
  } catch (e) {
    console.error(/** @type {Error} */ (e).message);
    process.exit(1);
  }
  const { port, urls } = running;
  console.log('');
  console.log('JTFO Turnierplaner – Live-Server läuft.');
  console.log(`  Auf diesem Gerät:   http://localhost:${port}/`);
  if (urls.length) urls.forEach((u) => console.log(`  Im WLAN erreichbar: ${u}`));
  else console.log('  Keine WLAN-Adresse gefunden. Ist dieses Gerät mit einem Netz verbunden?');
  console.log('');
  console.log('Handys müssen im selben WLAN oder Hotspot sein, um den QR-Code zu öffnen.');
  console.log('Beenden mit Strg+C.');
  const stop = () => {
    running.close().then(() => process.exit(0));
    setTimeout(() => process.exit(0), 1500).unref();
  };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
}

const direct = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (direct) main();
