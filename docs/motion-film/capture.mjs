// Render frames of a film page by stepping its render(t) clock. Usage:
//   node capture.mjs <film.html> stills <outdir> 1.0,2.5,…
//   node capture.mjs <film.html> frames <outdir> <start> <end> [workerIndex workerCount]
import { chromium } from '/tmp/chr/node_modules/playwright-core/index.mjs';
import path from 'node:path';
import fs from 'node:fs';
const [film, mode, out, a, b, wi = '0', wc = '1'] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ executablePath: '/tmp/chromium', args: ['--no-sandbox', '--no-zygote', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--force-color-profile=srgb', '--font-render-hinting=none'] });
const pg = await browser.newPage({ viewport: { width: 1080, height: 1920 }, deviceScaleFactor: 1 });
await pg.goto('file://' + path.resolve(film));
await pg.waitForTimeout(800);
if (mode === 'stills') {
  for (const t of a.split(',').map(Number)) {
    await pg.evaluate((x) => render(x), t);
    await pg.screenshot({ path: `${out}/t${t.toFixed(2).padStart(5, '0')}.jpg`, type: 'jpeg', quality: 90 });
  }
} else {
  const fps = 30, n0 = Math.round(Number(a) * fps), n1 = Math.round(Number(b) * fps);
  for (let i = n0 + Number(wi); i < n1; i += Number(wc)) {
    await pg.evaluate((x) => render(x), i / fps);
    await pg.screenshot({ path: `${out}/f${String(i).padStart(5, '0')}.jpg`, type: 'jpeg', quality: 92 });
  }
}
await browser.close();
