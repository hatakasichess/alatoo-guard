// Renders the partner materials in docs/partners to print-ready A4 PDFs:
//   node scripts/partner-docs.mjs
// Edit the HTML (contacts are marked in yellow), then run this again.
import { chromium } from '@playwright/test';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const dir = path.resolve('docs/partners');
const jobs = [
  ['one-pager-ru.html', 'one-pager-ru.pdf'],
  ['one-pager-en.html', 'one-pager-en.pdf'],
  ['qr-sign.html', 'qr-sign.pdf'],
  ['qr-sign.html?route=ala-archa', 'qr-sign-ala-archa.pdf']
];
const browser = await chromium.launch();
const page = await browser.newPage();
for (const [src, out] of jobs) {
  const [file, query] = src.split('?');
  await page.goto(pathToFileURL(path.join(dir, file)).href + (query ? `?${query}` : ''));
  await page.evaluate(() => document.fonts.ready);
  await page.pdf({ path: path.join(dir, out), format: 'A4', printBackground: true, preferCSSPageSize: true });
  console.log(out);
}
await browser.close();
