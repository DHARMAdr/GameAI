/*
 * tools/make-icon.cjs - draws the app icon (build/icon.png, 512x512) with the pre-installed Chromium.
 * WHY: the installer needs an icon. HOW: render an inline SVG (a glowing crystal) to PNG with Playwright.
 * IMPROVE: replace build/icon.png with real artwork any time (keep it square, 512 px or more).
 */
const { chromium } = require('playwright');
const fs = require('fs');
(async () => {
  fs.mkdirSync('build', { recursive: true });
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512"><defs><radialGradient id="g" cx="50%" cy="45%" r="60%"><stop offset="0" stop-color="#1b3a66"/><stop offset="1" stop-color="#070b16"/></radialGradient><linearGradient id="c" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#9ff0ff"/><stop offset="1" stop-color="#2d7fd6"/></linearGradient></defs><rect width="512" height="512" rx="96" fill="url(#g)"/><polygon points="256,60 372,200 256,452 140,200" fill="url(#c)"/><polygon points="256,60 372,200 256,230" fill="#d8fbff" opacity=".8"/><polygon points="256,230 372,200 256,452" fill="#1f5fb0" opacity=".7"/><polygon points="140,200 256,230 256,60" fill="#6fd8ff" opacity=".6"/></svg>`;
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 512, height: 512 } });
  await p.setContent('<body style="margin:0;background:transparent">' + svg + '</body>');
  await p.screenshot({ path: 'build/icon.png', omitBackground: true }); await b.close();
})();
