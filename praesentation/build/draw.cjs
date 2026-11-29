const { chromium } = require('playwright');
const fs = require('fs');
// Auslosung Ende-zu-Ende: Planer öffnet, drei Handys ziehen, Vollbild zeigt die Tafel (Bilder für die Folien)
const DIR = __dirname + '/shots/draw/';
const B = `http://localhost:${process.env.PORT || 5407}/`;
const STATE = fs.readFileSync(__dirname + '/draw-state.json', 'utf8');
const log = (...a) => console.log(...a);
fs.mkdirSync(DIR, { recursive: true });
(async () => {
  const b = await chromium.launch();
  const c = await b.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, colorScheme: 'light' });
  const p = await c.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push('planner: ' + e.message));
  await p.goto(B + '#planer', { waitUntil: 'networkidle' });
  await p.evaluate((s) => {
    localStorage.clear();
    localStorage.setItem('jtfo-turnierplaner:v1', s);
  }, STATE);
  await p.reload({ waitUntil: 'networkidle' });
  const skip = p.getByRole('button', { name: /Überspringen/ });
  if (await skip.count()) {
    await skip.first().click();
    await p.waitForTimeout(300);
  }
  await p.getByRole('heading', { name: 'Auslosung per Handy' }).scrollIntoViewIfNeeded();
  await p.waitForTimeout(600);
  await p.screenshot({ path: DIR + '01-planer-start.png' });
  await p.getByRole('button', { name: /Auslosung öffnen/ }).click();
  await p.getByText('Zum Ziehen: diesen Code scannen.').waitFor({ timeout: 15000 });
  await p.waitForTimeout(800);
  await p.getByRole('heading', { name: 'Auslosung per Handy' }).scrollIntoViewIfNeeded();
  await p.screenshot({ path: DIR + '02-planer-offen.png' });
  const sess = await p.evaluate(() => JSON.parse(localStorage.getItem('jtfo-turnierplaner:live')));
  log('code', sess.code);

  const tv = await c.newPage();
  tv.on('pageerror', (e) => errors.push('tv: ' + e.message));
  await tv.setViewportSize({ width: 1920, height: 1080 });
  await tv.goto(B + '?screen=' + sess.code, { waitUntil: 'networkidle' });
  await tv.waitForTimeout(2500);
  await tv.screenshot({ path: DIR + '03-tv-leer.png' });

  const phones = [];
  const schemes = ['light', 'dark', 'light'];
  for (let i = 0; i < 3; i++) {
    const hc = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, colorScheme: schemes[i], hasTouch: true, isMobile: true });
    const h = await hc.newPage();
    h.on('pageerror', (e) => errors.push('phone' + i + ': ' + e.message));
    await h.goto(B + '?los=' + sess.code, { waitUntil: 'networkidle' });
    await h.getByRole('heading', { name: 'Eure Mannschaft' }).waitFor({ timeout: 15000 });
    if (i < 2) await h.screenshot({ path: DIR + `1${i}-handy-wahl-${schemes[i]}.png`, fullPage: true });
    const tiles = h.getByRole('radio');
    await tiles.nth(1).click();
    const name = (await tiles.nth(1).innerText()).trim();
    const t0 = Date.now();
    await h.getByRole('button', { name: /Los ziehen/ }).click();
    await h.getByText('Das Los wird gezogen').waitFor({ timeout: 8000 });
    await h.waitForTimeout(300);
    if (i === 0) await h.screenshot({ path: DIR + '12-handy-trommel.png' });
    await h.getByRole('heading', { name: /Ihr spielt in Staffel/ }).waitFor({ timeout: 25000 });
    log('phone', i, name, 'result after', Date.now() - t0, 'ms');
    await h.waitForTimeout(250);
    if (i === 0) await h.screenshot({ path: DIR + '13-handy-landung.png' });
    await h.waitForTimeout(900);
    await h.screenshot({ path: DIR + `14-handy-ergebnis-${i}-${schemes[i]}.png`, fullPage: true });
    phones.push(h);
  }
  const hc4 = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, colorScheme: 'dark' });
  const h4 = await hc4.newPage();
  await h4.goto(B + '?los=' + sess.code, { waitUntil: 'networkidle' });
  await h4.getByRole('heading', { name: 'Eure Mannschaft' }).waitFor({ timeout: 15000 });
  log('offene Mannschaften auf viertem Handy', await h4.getByRole('radio').count());

  await tv.waitForTimeout(5500);
  await tv.screenshot({ path: DIR + '04-tv-drei.png' });
  await p.getByRole('heading', { name: 'Auslosung per Handy' }).scrollIntoViewIfNeeded();
  await p.waitForTimeout(400);
  await p.screenshot({ path: DIR + '05-planer-drei.png' });

  await p.getByRole('button', { name: /Rest zulosen/ }).click();
  await p.waitForTimeout(800);
  await p.screenshot({ path: DIR + '06-planer-fertig.png' });
  const st = await p.evaluate(() => JSON.parse(localStorage.getItem('jtfo-turnierplaner:v1')));
  const d = st.draw[st.tournaments[0].id];
  const groups = [[], []];
  d.picks.forEach((x) => groups[x.group].push(d.teams[x.team]));
  const order = st.tournaments[0].teams;
  const planned = [order.filter((_, i) => i % 2 === 0), order.filter((_, i) => i % 2 === 1)];
  log('gelost A', groups[0].join(', '));
  log('gelost B', groups[1].join(', '));
  log('Liste  ', order.join(', '));
  log('passt', JSON.stringify(groups.map((g) => g.slice().sort())) === JSON.stringify(planned.map((g) => g.slice().sort())));
  await tv.waitForTimeout(6000);
  await tv.screenshot({ path: DIR + '07-tv-fertig.png' });
  await phones[1].waitForTimeout(2500);
  await phones[1].screenshot({ path: DIR + '15-handy-komplett-dark.png', fullPage: true });

  await p.locator('nav[aria-label="Schritte"] button').nth(2).click();
  await p.waitForTimeout(1200);
  await p.screenshot({ path: DIR + '08-planung.png' });
  await p.locator('nav[aria-label="Schritte"] button').nth(1).click();
  await p.waitForTimeout(800);
  await p.getByRole('button', { name: 'Auslosung beenden' }).click();
  await p.waitForTimeout(600);
  await p.getByRole('heading', { name: 'Auslosung per Handy' }).scrollIntoViewIfNeeded();
  await p.screenshot({ path: DIR + '09-planer-beendet.png' });
  await tv.waitForTimeout(6500);
  await tv.screenshot({ path: DIR + '10-tv-spielbetrieb.png' });
  log('errors', errors);
  await b.close();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
