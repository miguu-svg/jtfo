// Baut aus dem Vite-Build eine Seite für Claude Artifacts:
// Artifacts setzen <!doctype>, <html>, <head> und <body> selbst – die Seite liefert nur den Inhalt.
import { mkdirSync, readFileSync, writeFileSync, copyFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const dist = 'dist';
const out = 'dist-artifact';
const html = readFileSync(join(dist, 'index.html'), 'utf8');
const title = /<title>([\s\S]*?)<\/title>/.exec(html)?.[1] ?? 'Spielstand – Der Turnierplaner';
const icon = /<link rel="icon"[^>]*>/.exec(html)?.[0] ?? '';
const style = /<style>([\s\S]*?)<\/style>/.exec(html)?.[1] ?? '';

mkdirSync(join(out, 'assets'), { recursive: true });
for (const f of readdirSync(join(dist, 'assets'))) copyFileSync(join(dist, 'assets', f), join(out, 'assets', f));

// pdf-lib trägt das Ersatzzeichen U+FFFD in seinen Zeichentabellen. Artifacts lehnen es im Quelltext ab;
// als Escape-Sequenz geschrieben bleibt die Bedeutung in den String-Literalen dieselbe.
const js = join(out, 'assets', 'app.js');
writeFileSync(js, readFileSync(js, 'utf8').replaceAll('\uFFFD', '\\uFFFD'));

// Farbschema vor dem ersten Bild setzen (gespeicherte Wahl), damit nichts aufblitzt
const themeScript = `<script>try{var t=localStorage.getItem('jtfo-turnierplaner:theme');if(t==='light'||t==='dark')document.documentElement.dataset.theme=t}catch(e){}</script>`;

const page = `<title>${title}</title>
${icon}
<meta name="claude:viewport-fit-sides" content="cover">
${themeScript}
<style>${style}</style>
<link rel="stylesheet" href="assets/app.css">
<div id="root"></div>
<script type="module" src="assets/app.js"></script>
`;
writeFileSync(join(out, 'index.html'), page);
console.log('dist-artifact/index.html', page.length, 'Zeichen;', readdirSync(join(out, 'assets')).join(', '));
