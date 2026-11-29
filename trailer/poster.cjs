// Standbild für das Poster: Handy und Beamer aus der Live-Szene, ohne Titelzeile (dort sitzt der Abspielknopf).
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
  await p.goto(`http://127.0.0.1:${process.env.STAGE_PORT || 5405}/stage.html`);
  await p.evaluate(() => window.ready);
  await p.evaluate(() => {
    window.render(28.6);
    document.getElementById('s5t').style.opacity = 0;
    // Bild etwas tiefer setzen, damit es mittig sitzt
    document.getElementById('s5').style.transform = 'translateY(70px)';
  });
  await p.screenshot({ path: __dirname + '/work/poster.png' });
  await b.close();
})();
