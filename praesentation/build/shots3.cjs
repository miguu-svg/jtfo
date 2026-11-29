const { chromium } = require('playwright');
const OUT = __dirname + '/shots/';
const B = `http://localhost:${process.env.PORT || 5407}/`;
const NOTE = 'Das Finale beginnt 15 Minuten später, die Siegerehrung direkt danach.';
(async () => {
  const b = await chromium.launch({ args: ['--lang=de-DE'], env: { ...process.env, LANG: 'de_DE.UTF-8', LANGUAGE: 'de' } });
  const errs = [];
  const ctx = (o) => b.newContext({ locale: 'de-DE', reducedMotion: 'reduce', ...o });
  const watch = (p, tag) => { p.on('pageerror', (e) => errs.push(tag + ': ' + e.message.slice(0, 160))); return p; };
  const prep = async (p) => {
    await p.goto(B + '#planer', { waitUntil: 'networkidle' });
    await p.evaluate(() => localStorage.clear());
    await p.reload({ waitUntil: 'networkidle' });
    const skip = p.getByRole('button', { name: /Überspringen/ });
    if (await skip.count()) { await skip.first().click(); await p.waitForTimeout(300); }
    await p.addStyleTag({ content: 'footer{opacity:0!important}' });
  };
  const step = async (p, n) => { await p.locator('nav[aria-label="Schritte"] button').nth(n).click(); await p.waitForTimeout(900); };
  const to = async (p, sel, off = -130) => { await p.locator(sel).first().scrollIntoViewIfNeeded(); await p.evaluate((o) => window.scrollBy(0, o), off); await p.waitForTimeout(700); };

  // Startseite und Erklärseite
  {
    const c = await ctx({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, colorScheme: 'light' });
    const p = watch(await c.newPage(), 'start');
    await p.goto(B, { waitUntil: 'networkidle' }); await p.waitForTimeout(1500);
    await p.screenshot({ path: OUT + 'start.png' });
    await p.goto(B + '#so-funktionierts', { waitUntil: 'networkidle' }); await p.waitForTimeout(1500);
    await p.screenshot({ path: OUT + 'so-funktionierts.png' });
    await c.close();
  }
  // Planer: Schritte 1-3, Ergebnisse, Urkunden
  {
    const c = await ctx({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, colorScheme: 'light' });
    const p = watch(await c.newPage(), 'planer'); await prep(p);
    await p.screenshot({ path: OUT + 'schritt1.png' });
    await step(p, 1); await p.screenshot({ path: OUT + 'schritt2.png' });
    await step(p, 2); await p.screenshot({ path: OUT + 'schritt3.png' });
    await step(p, 4);
    await p.getByRole('button', { name: /simulieren/ }).first().click(); await p.waitForTimeout(900);
    await to(p, '#ergebnisse', -110);
    await p.screenshot({ path: OUT + 'ergebnisse.png' });
    await step(p, 5); await p.waitForTimeout(1500);
    await p.screenshot({ path: OUT + 'schritt6.png' });
    await c.close();
  }
  // Live: ein Stand für Handy, Vollbild, Hinweise, Helfer, Zeitplan
  const c = await ctx({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, colorScheme: 'light' });
  const p = watch(await c.newPage(), 'live'); await prep(p);
  await step(p, 4);
  await p.getByRole('button', { name: 'Live schalten' }).first().click(); await p.waitForTimeout(2500);
  const sess = await p.evaluate(() => JSON.parse(localStorage.getItem('jtfo-turnierplaner:live')));
  // erstes Spiel des Plans aus der Engine der App
  const first = await p.evaluate(async () => {
    const s = JSON.parse(localStorage.getItem('jtfo-turnierplaner:v1'));
    const { planTournaments } = await import('/src/engine/plan.ts');
    const { scheduleWithEdits } = await import('/src/engine/schedEdits.ts');
    const plans = planTournaments(s);
    const sch = scheduleWithEdits(s.venue, plans, s);
    const it = [...sch.items].sort((a, b) => a.start - b.start || a.court - b.court)[0];
    return it.matchId;
  });
  console.log('erstes Spiel', first);
  const send = (raw) => p.evaluate(async ({ code, pin, raw, matchId }) => (await fetch('api/live/' + code, { method: 'POST', headers: { 'content-type': 'application/json', 'x-helper-pin': pin }, body: JSON.stringify({ kind: 'score', matchId, raw, final: false }) })).status, { code: sess.code, pin: sess.pin, raw, matchId: first });
  // Hinweis
  await to(p, '#hinweise');
  await p.getByPlaceholder(/Zum Beispiel: Das Finale/).fill(NOTE);
  await p.getByRole('button', { name: 'Hinweis veröffentlichen' }).click(); await p.waitForTimeout(1200);
  await to(p, '#hinweise');
  await p.screenshot({ path: OUT + 'hinweise.png' });
  console.log('score', await send([1, 1]));
  // Handy
  const hc = await ctx({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, colorScheme: 'dark' });
  const h = watch(await hc.newPage(), 'handy');
  await h.goto(B + '?live=' + sess.code, { waitUntil: 'networkidle' });
  await h.getByText('läuft,').first().waitFor({ timeout: 25000 });
  await h.waitForTimeout(800);
  console.log('score', await send([2, 1]));
  await h.locator('.goal-badge').first().waitFor({ timeout: 25000 });
  await h.waitForTimeout(900);
  await h.screenshot({ path: OUT + 'handy-tor-dark.png' });
  await h.getByRole('radio', { name: 'Tabellen' }).click(); await h.waitForTimeout(800);
  await h.screenshot({ path: OUT + 'handy-livetabelle-dark.png' });
  // Vollbild im selben Stand
  await p.waitForTimeout(3500);
  const tv = await c.newPage(); await tv.setViewportSize({ width: 1920, height: 1080 });
  await tv.goto(B + '?screen=local', { waitUntil: 'networkidle' }); await tv.waitForTimeout(1500);
  await tv.mouse.move(5, 5); await tv.waitForTimeout(3500);
  await tv.screenshot({ path: OUT + 'vollbild.png' });
  await tv.close();
  // Helfer
  const hc2 = await ctx({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, colorScheme: 'light' });
  const h2 = watch(await hc2.newPage(), 'helfer');
  await h2.goto(B + '?helfer=' + sess.code, { waitUntil: 'networkidle' }); await h2.waitForTimeout(800);
  await h2.locator('input').first().fill(sess.pin); await h2.keyboard.press('Enter'); await h2.waitForTimeout(2000);
  await h2.screenshot({ path: OUT + 'helfer.png' });
  // Zeitplan: zweites Spiel auf Feld 1 legen -> Konflikt
  await to(p, '#zeitplan-anpassen');
  const edit = p.getByRole('button', { name: /^Ändern:/ });
  console.log('Ändern-Knöpfe', await edit.count());
  await edit.nth(1).click(); await p.waitForTimeout(600);
  const grp = p.getByRole('group', { name: /ändern$/ }).first();
  const f1 = grp.getByRole('radio', { name: 'Feld 1' });
  if (await f1.count()) await f1.first().click(); else await grp.locator('select').first().selectOption('0');
  await p.waitForTimeout(900);
  await to(p, '#zeitplan-anpassen', -110);
  await p.screenshot({ path: OUT + 'zeitplan.png' });
  console.log('Code', sess.code, 'Fehler:', errs.length ? [...new Set(errs)].join(' | ') : 'keine');
  await b.close();
})();
