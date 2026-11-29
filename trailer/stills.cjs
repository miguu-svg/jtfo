// Standbilder zu bestimmten Zeitpunkten: node stills.cjs 1.2 3.4 ...  -> work/stills/t-1.20.jpg, dazu ein Kontaktbogen
const { chromium } = require('playwright');
const fs = require('fs');
const OUT = __dirname + '/work/stills/';
fs.mkdirSync(OUT, { recursive: true });
(async () => {
  const times = process.argv.slice(2).map(Number);
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  p.on('console', (m) => m.type() === 'error' && errs.push(m.text()));
  await p.goto(`http://127.0.0.1:${process.env.STAGE_PORT || 5405}/stage.html`);
  await p.evaluate(() => window.ready);
  for (const t of times) {
    await p.evaluate((t) => window.render(t), t);
    await p.screenshot({ path: `${OUT}t-${t.toFixed(2)}.jpg`, type: 'jpeg', quality: 85 });
  }
  console.log('errors', errs);
  await b.close();
})();
