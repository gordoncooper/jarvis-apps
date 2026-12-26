// Accessibility: axe on each state of the sample, on a phone and a desk. Exits 1 if it finds anything.
//   BUN=bun node test/axe.mjs       needs `npm install` here for axe-core, and Playwright
import { createRequire } from 'node:module';
import { onSample, STATES } from './sample.mjs';

const axe = createRequire(import.meta.url)('axe-core');
let found = 0;
// axe is put in from outside, which the page's own policy rightly refuses.
await onSample(async (open) => {
  for (const viewport of [{ width: 390, height: 844 }, { width: 1280, height: 900 }]) for (const show of STATES) {
    const page = await open(show, viewport);
    if (!show) { await page.locator('.line').first().click(); await page.waitForSelector('.detail'); }
    await page.evaluate(axe.source);
    const { violations } = await page.evaluate(() => axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'] }));
    found += violations.length;
    console.log(`${viewport.width} px, ${show || 'better'}: ${violations.length ? '' : 'nothing'}`);
    for (const v of violations) console.log(`  ${v.id} (${v.impact}): ${v.nodes.map((n) => n.target).join(' | ')}`);
    await page.context().close();
  }
}, { bypassCSP: true });
process.exit(found ? 1 : 0);
