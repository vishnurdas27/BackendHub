// Smoke test: open every page, fail on JS errors or sideways scrolling at phone width.
// Usage: npm test            (starts its own server on port 5199)
//        npm test -- rest.html caching-lesson.html   (only some pages)
import { spawn } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const PORT = 5199;
const only = process.argv.slice(2);
const pages = (only.length ? only : readdirSync(new URL('../site', import.meta.url)).filter(f => f.endsWith('.html'))).sort();

const server = spawn(process.execPath, ['scripts/serve.mjs', String(PORT)], { cwd: ROOT, stdio: 'ignore' });
await new Promise(r => setTimeout(r, 600));

const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
let failed = 0;
try {
  for (const width of [1280, 390]) {
    const page = await browser.newPage({ viewport: { width, height: 900 } });
    for (const name of pages) {
      const errors = [];
      const onErr = e => errors.push(String(e));
      page.on('pageerror', onErr);
      await page.goto(`http://localhost:${PORT}/${name}`, { waitUntil: 'load' });
      await page.waitForTimeout(400);
      const scrollW = await page.evaluate(() => document.documentElement.scrollWidth);
      page.off('pageerror', onErr);
      const problems = [...errors];
      if (scrollW > width + 1) problems.push(`scrolls sideways (${scrollW}px wide)`);
      if (problems.length) { failed++; console.log(`✗ ${name} @${width}px: ${problems.join(' | ')}`); }
    }
    await page.close();
  }
} finally {
  await browser.close();
  server.kill();
}
console.log(failed ? `\n${failed} problem(s) found across ${pages.length} pages.` : `All ${pages.length} pages OK at 1280px and 390px.`);
process.exit(failed ? 1 : 0);
