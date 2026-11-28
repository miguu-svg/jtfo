/**
 * Live-Modus auf Vercel: dieselbe API wie der kleine Server (server/live-server.mjs),
 * hier als Vercel Function unter /api/live/:code.
 *
 * Der Stand liegt im Vercel Runtime Cache (regional, Region steht in vercel.json).
 * Er ist flüchtig: Die App der Turnierleitung sendet deshalb alle zwei Minuten ein
 * Lebenszeichen, das einen verlorenen Eintrag wiederherstellt.
 */
import { getCache } from '@vercel/functions';
import { createLiveApi } from '../../server/live-api.mjs';

const cache = getCache({ namespace: 'jtfo-live' });

const api = createLiveApi({
  storage: {
    get: (code) => cache.get(code),
    set: (code, entry, ttl) => cache.set(code, entry, { ttl, name: 'jtfo-live' }),
    delete: (code) => cache.delete(code),
  },
  // Viele Handys fragen alle vier Sekunden: Das CDN beantwortet gleiche Anfragen zwei Sekunden lang selbst.
  cdnCacheSeconds: 2,
  // Live-Stände vom Feld lösen viele kleine Übertragungen aus
  writesPerMinute: 120,
});

const send = (r, head) => new Response(head ? null : r.body, { status: r.status, headers: r.headers });

export default {
  async fetch(request) {
    const url = new URL(request.url);
    const method = request.method.toUpperCase();
    if (Number(request.headers.get('content-length') || 0) > api.maxBytes) return send(api.tooLarge(), false);
    let body = '';
    if (method === 'PUT' || method === 'POST') {
      body = await request.text();
      if (Buffer.byteLength(body, 'utf8') > api.maxBytes) return send(api.tooLarge(), false);
    }
    const headers = Object.fromEntries(request.headers);
    try {
      const r = await api.handle(method, url.pathname + url.search, headers, body);
      return send(r, method === 'HEAD');
    } catch {
      return Response.json({ error: 'Der Live-Speicher ist gerade nicht erreichbar.', code: 'storage' }, { status: 503, headers: { 'cache-control': 'no-store', 'retry-after': '10' } });
    }
  },
};
