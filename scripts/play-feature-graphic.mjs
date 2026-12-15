// Google Play feature graphic (1024x500) per language, using the map screenshot of that language.
// Run scripts/play-screenshots.mjs first, then: node scripts/play-feature-graphic.mjs
import { chromium } from '@playwright/test';
import { readFileSync } from 'node:fs';
const root = process.cwd().replace(/\\/g, '/');
const icon = 'data:image/png;base64,' + readFileSync(`${root}/public/pwa-512x512.png`).toString('base64');
const texts = {
  ru: ['Горы Кыргызстана без интернета', 'Офлайн-карты 230 маршрутов, SOS и таймер «Я вернулся»'],
  ky: ['Кыргыз тоолору интернетсиз', '230 маршруттун оффлайн картасы, SOS жана «Мен кайттым» таймери'],
  en: ['Kyrgyz mountains, offline', 'Offline maps of 230 routes, SOS and an "I am back" timer']
};
const b = await chromium.launch({ channel: 'chrome' });
const page = await b.newPage({ viewport: { width: 1024, height: 500 }, deviceScaleFactor: 1 });
for (const [lang, [title, sub]] of Object.entries(texts)) {
  const phone = 'data:image/png;base64,' + readFileSync(`${root}/docs/play/screenshots/${lang}/1-map.png`).toString('base64');
  await page.setContent(`<!doctype html><html><head><style>
    html,body{margin:0;width:1024px;height:500px;overflow:hidden;background:#080B0F;font-family:'Segoe UI',Inter,Arial,sans-serif}
    .bg{position:absolute;inset:0;background:radial-gradient(900px 420px at 18% 0%,rgba(14,165,233,.22),transparent 60%),radial-gradient(700px 400px at 100% 100%,rgba(16,185,129,.16),transparent 60%)}
    svg.mtn{position:absolute;left:0;bottom:0;width:1024px;height:220px}
    .txt{position:absolute;left:64px;top:96px;width:560px;color:#fff}
    .brand{display:flex;align-items:center;gap:18px;margin-bottom:30px}
    .brand img{width:84px;height:84px;border-radius:20px;box-shadow:0 10px 30px rgba(0,0,0,.5)}
    .brand span{font-size:44px;font-weight:700;letter-spacing:-.5px}
    h1{margin:0 0 14px;font-size:40px;line-height:1.12;font-weight:700;letter-spacing:-.5px}
    p{margin:0;font-size:22px;line-height:1.35;color:#BAE6FD}
    .phone{position:absolute;right:70px;top:38px;width:236px;height:420px;border-radius:30px;padding:8px;background:#1b2230;box-shadow:0 30px 60px rgba(0,0,0,.6),0 0 0 1px rgba(255,255,255,.08)}
    .phone img{width:100%;height:100%;object-fit:cover;object-position:top;border-radius:23px}
  </style></head><body><div class="bg"></div>
  <svg class="mtn" viewBox="0 0 1024 220" preserveAspectRatio="none"><path d="M0 220 L0 150 L90 95 L150 130 L250 40 L330 110 L400 70 L470 125 L560 60 L640 120 L720 80 L800 140 L900 90 L1024 150 L1024 220Z" fill="rgba(56,189,248,.07)"/><path d="M0 220 L0 185 L120 140 L210 170 L320 115 L420 170 L520 130 L610 175 L720 135 L820 180 L930 145 L1024 175 L1024 220Z" fill="rgba(56,189,248,.10)"/></svg>
  <div class="txt"><div class="brand"><img src="${icon}"><span>AlaToo Guard</span></div><h1>${title}</h1><p>${sub}</p></div>
  <div class="phone"><img src="${phone}"></div></body></html>`);
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${root}/docs/play/feature-graphic-${lang}.png` });
}
await b.close();
