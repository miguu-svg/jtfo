// Live-Szenen des Trailers aus der laufenden App, alle im selben Moment:
// Spiel 1 (10:10, Feld 1, SV Grün-Weiß gegen TuS Wiesengrund) läuft, es steht 1:1, dann fällt das 2:1.
// Uhr auf allen Geräten fest auf CLOCK (Standard 10:16 am Turniertag des Beispiels).
//
//   PORT=5419 node capture-live.cjs     (Dev-Server der App muss auf PORT laufen)
//
// Schreibt nach assets/: phone-before.png, phone-after.png (Handy 6x), tv.png (Vollbild nach dem Tor),
// report.png (Spielbericht zu Spiel 1, ausgefüllt mit 2:1) und phone-boxes.js (Ausschnitte für stage.html).
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const OUT = path.join(__dirname, 'assets') + '/';
const PORT = process.env.PORT || '5419';
const B = `http://localhost:${PORT}/`;
const CLOCK = new Date(process.env.CLOCK || '2026-12-05T10:16:00');
const DPR = 6;

/** Handy und Vollbild zeigen den Zeitpunkt der letzten Übertragung; er soll zur festen Uhr passen. */
async function fixUpdatedAt(page) {
  await page.route('**/api/live/**', async (route) => {
    const resp = await route.fetch();
    let body = await resp.text();
    try {
      const j = JSON.parse(body);
      if (typeof j.updatedAt === 'number') j.updatedAt = CLOCK.getTime();
      body = JSON.stringify(j);
    } catch {
      /* kein JSON: unverändert */
    }
    await route.fulfill({ response: resp, body });
  });
}

(async () => {
  const b = await chromium.launch();
  const errs = [];
  const watch = (p) => p.on('pageerror', (e) => errs.push(e.message.slice(0, 160)));

  // Planer der Turnierleitung (Live einschalten, Stände wie vom Helfer senden)
  const c = await b.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, colorScheme: 'dark', locale: 'de-DE' });
  const p = await c.newPage();
  watch(p);
  await p.goto(B + '#planer', { waitUntil: 'networkidle' });
  await p.evaluate(() => localStorage.clear());
  await p.reload({ waitUntil: 'networkidle' });
  const skip = p.getByRole('button', { name: /Überspringen/ });
  if (await skip.count()) { await skip.first().click(); await p.waitForTimeout(300); }
  await p.locator('nav[aria-label="Schritte"] button').nth(4).click(); // Schritt 5: Turnierverlauf
  await p.waitForTimeout(800);
  await p.getByRole('button', { name: 'Live schalten' }).first().click();
  await p.waitForTimeout(2000);
  const sess = await p.evaluate(() => JSON.parse(localStorage.getItem('jtfo-turnierplaner:live')));
  const st = await p.evaluate(() => JSON.parse(localStorage.getItem('jtfo-turnierplaner:v1')));
  const M = `${st.tournaments[0].id}:g0:0-6`; // Spiel 1: SV Grün-Weiß gegen TuS Wiesengrund, 10:10 auf Feld 1
  const send = (raw) =>
    p.evaluate(
      async ({ code, pin, raw, matchId }) => (await fetch('api/live/' + code, { method: 'POST', headers: { 'content-type': 'application/json', 'x-helper-pin': pin }, body: JSON.stringify({ kind: 'score', matchId, raw, final: false }) })).status,
      { code: sess.code, pin: sess.pin, raw, matchId: M },
    );
  await send([1, 1]);

  // Handy eines Zuschauers, Nahaufnahme-tauglich (6x)
  const hc = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: DPR, colorScheme: 'dark', locale: 'de-DE' });
  const h = await hc.newPage();
  watch(h);
  await h.clock.setFixedTime(CLOCK);
  await fixUpdatedAt(h);
  await h.goto(B + '?live=' + sess.code, { waitUntil: 'networkidle' });
  await h.getByText('läuft,').first().waitFor({ timeout: 25000 });
  await h.addStyleTag({ content: '.theme-switch{visibility:hidden!important}' });
  await h.waitForTimeout(1500);
  const boxes = () =>
    h.evaluate(() => {
      const r = (el) => { if (!el) return null; const q = el.getBoundingClientRect(); return { x: q.x, y: q.y, w: q.width, h: q.height }; };
      const card = document.querySelector('section.panel[aria-label="Feld 1"]');
      const score = card && [...card.querySelectorAll('[aria-label]')].find((x) => /^\d+:\d+$/.test(x.getAttribute('aria-label')));
      const digits = score ? [...score.querySelectorAll('.flipc')].map(r) : [];
      const badge = card && card.querySelector('.goal-badge');
      return { card: r(card), digits, badge: r(badge), text: card ? card.innerText : '' };
    });
  await h.screenshot({ path: OUT + 'phone-before.png' });
  const before = await boxes();
  if (!/TuS Wiesengrund/.test(before.text) || !/1:1|1\s*:\s*1/.test(before.text.replace(/\n/g, ''))) errs.push('Feld 1 zeigt nicht Spiel 1 mit 1:1: ' + before.text.replace(/\n/g, ' | '));

  // Vollbild am Rechner der Turnierleitung (liest den Stand direkt aus dem Browser)
  await p.waitForTimeout(4000);
  const tv = await c.newPage();
  watch(tv);
  await tv.clock.setFixedTime(CLOCK);
  await tv.setViewportSize({ width: 1920, height: 1080 });
  await tv.goto(B + '?screen=local', { waitUntil: 'networkidle' });
  await tv.waitForTimeout(1500);
  await tv.mouse.move(5, 5);

  // Tor zum 2:1
  await send([2, 1]);
  await h.locator('.goal-badge').first().waitFor({ timeout: 25000 });
  await h.waitForTimeout(1300);
  await h.screenshot({ path: OUT + 'phone-after.png' });
  const after = await boxes();
  for (let i = 0; i < 60; i++) {
    const t = await tv.evaluate(() => [...document.querySelectorAll('.tv-pts')].map((x) => x.textContent).join(','));
    if (t.split(',').includes('2')) break;
    await tv.waitForTimeout(250);
  }
  await tv.waitForTimeout(2500);
  await tv.screenshot({ path: OUT + 'tv.png' });
  const tvText = await tv.evaluate(() => document.body.innerText.slice(0, 400).replace(/\n/g, ' | '));

  // Spielbericht zu Spiel 1 am Handy des Schiedsrichters, ausgefüllt mit 2:1
  const rc = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, colorScheme: 'dark', locale: 'de-DE' });
  const r = await rc.newPage();
  watch(r);
  await r.clock.setFixedTime(CLOCK);
  await r.goto(B + `?bericht=${sess.code}&m=1&k=000000000000`, { waitUntil: 'networkidle' });
  await r.waitForTimeout(2500);
  const plus = r.getByRole('button', { name: /mehr|plus|\+/i });
  if (await plus.count()) { await plus.nth(0).click(); await plus.nth(0).click(); await plus.nth(1).click(); }
  await r.waitForTimeout(600);
  await r.screenshot({ path: OUT + 'report.png' });
  const reportText = await r.evaluate(() => document.body.innerText.slice(0, 200).replace(/\n/g, ' | '));

  // Ausschnitte für stage.html in Bildpunkten des 6x-Bildes, mit etwas Rand
  const px = (q, m) => ({ x: Math.round(q.x * DPR - m), y: Math.round(q.y * DPR - m), w: Math.round(q.w * DPR + 2 * m), h: Math.round(q.h * DPR + 2 * m) });
  const out = {
    card: px(after.card, 0),
    dig: px(after.digits[0], 8),
    badge: px(after.badge, 7),
    ph: { w: 390 * DPR, h: 844 * DPR },
  };
  fs.writeFileSync(OUT + 'phone-boxes.json', JSON.stringify({ before, after, out }, null, 1));
  console.log(JSON.stringify({ code: sess.code, out, before: before.text.replace(/\n/g, ' | '), tv: tvText, report: reportText }, null, 1));
  console.log('errors', JSON.stringify(errs));
  await b.close();
})();
