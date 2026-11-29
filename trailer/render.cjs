// Alle Einzelbilder des Trailers: 30 fps, 1920 x 1080 -> work/frames/00000.jpg …
const { chromium } = require('playwright');
const fs = require('fs');
const OUT = __dirname + '/work/frames/';
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });
(async () => {
  const FPS = 30;
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(`http://127.0.0.1:${process.env.STAGE_PORT || 5405}/stage.html`);
  await p.evaluate(() => window.ready);
  const total = await p.evaluate(() => window.TOTAL);
  const n = Math.round(total * FPS);
  const t0 = Date.now();
  for (let i = 0; i < n; i++) {
    await p.evaluate((t) => window.render(t), i / FPS);
    await p.screenshot({ path: OUT + String(i).padStart(5, '0') + '.jpg', type: 'jpeg', quality: 94 });
    if (i % 200 === 0) console.log(i, '/', n, Math.round((Date.now() - t0) / 1000) + 's');
  }
  console.log('frames', n, 'errors', errs);
  await b.close();
})();
