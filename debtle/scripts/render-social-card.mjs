// Run from debtle/: node scripts/render-social-card.mjs
// Uses the existing d3-hierarchy and Playwright development dependencies.
// CHROMIUM_PATH may point to an installed Chromium; otherwise run:
// npx playwright install chromium
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { chromium } from '@playwright/test';
import { hierarchy, treemap, treemapSquarify } from 'd3-hierarchy';

// Deliberately invented shares. No puzzle data, country ID, date or answer is read.
// Colors match src/data/index.ts. The logo is copied from public/favicon.svg.
const creditors = [
  { name: 'World Bank', value: 35, color: '#297b68', text: '#ffffff' },
  { name: 'China', value: 25, color: '#3e72a9', text: '#ffffff' },
  { name: 'Bondholders', value: 20, color: '#dfa06d', text: '#382516' },
  { name: 'IMF', value: 10, color: '#ae95cc', text: '#30203e' },
  { name: 'Other lenders', value: 10, color: '#a0a8b3', text: '#25303a' },
];
const root = hierarchy({ children: creditors }).sum(d => d.value || 0).sort((a, b) => b.value - a.value);
const tiles = treemap().tile(treemapSquarify.ratio(1.25)).size([474, 300]).paddingInner(4).round(true)(root).leaves();
const favicon = await readFile('public/favicon.svg', 'utf8');
const logo = favicon.replace(/^.*?<svg[^>]*>/s, '').replace(/<\/svg>\s*$/, '');
const tileSvg = tiles.map(({ x0, y0, x1, y1, data }) => {
  const small = y1 - y0 < 100;
  const narrow = x1 - x0 < 130;
  const font = narrow ? 16 : small ? 18 : 23;
  const label = narrow && data.name.includes(' ')
    ? data.name.split(' ').map((word, i) => `<tspan x="17" dy="${i ? 22 : 0}">${word}</tspan>`).join('')
    : data.name;
  const valueY = narrow && data.name.includes(' ') ? 95 : small ? 56 : 69;
  return `<g transform="translate(${x0} ${y0})">
    <rect width="${x1 - x0}" height="${y1 - y0}" rx="3" fill="${data.color}"/>
    <text x="17" y="${small ? 29 : 36}" font-size="${font}" font-weight="600" fill="${data.text}">${label}</text>
    <text x="17" y="${valueY}" font-size="${narrow || small ? 21 : 25}" fill="${data.text}" opacity=".92">${data.value}%</text>
  </g>`;
}).join('\n');
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630" role="img" aria-labelledby="title description">
  <title id="title">Debtle — Guess the country from its creditors</title>
  <desc id="description">A daily country guessing game. One country, six guesses, every day. The creditor treemap is an invented example, not a puzzle answer.</desc>
  <defs>
    <filter id="shadow" x="-15%" y="-15%" width="130%" height="140%"><feDropShadow dx="0" dy="12" stdDeviation="16" flood-color="#164c40" flood-opacity=".08"/></filter>
  </defs>
  <rect width="1200" height="630" fill="#f8f9fb"/>
  <rect width="1200" height="8" fill="#164c40"/>
  <g font-family="Inter, Arial, sans-serif" fill="#203c34">
    <g transform="translate(58 53) scale(1.25)">${logo}</g>
    <text x="136" y="100" font-size="55" font-weight="750" letter-spacing="-3">debtle<tspan fill="#85a493">.</tspan></text>
    <text x="1142" y="87" text-anchor="end" font-size="16" font-weight="600" letter-spacing="2.2" fill="#6f8279">A DAILY GEOGRAPHY GAME</text>

    <text x="58" y="248" font-size="54" font-weight="550" letter-spacing="-2">Guess the country</text>
    <text x="58" y="318" font-family="Georgia, 'Noto Serif', serif" font-size="51" font-style="italic" letter-spacing="-1.8" fill="#51826e">from its creditors.</text>
    <text x="61" y="380" font-size="22" fill="#5b7167">One country. Six guesses. Every day.</text>

    <g filter="url(#shadow)">
      <rect x="630" y="164" width="512" height="398" rx="17" fill="#ffffff" stroke="#e4e9e6"/>
    </g>
    <text x="650" y="198" font-size="14" font-weight="600" letter-spacing="1.5" fill="#6f8279">WHO OWES THIS DEBT?</text>
    <g transform="translate(649 216)">${tileSvg}</g>
    <text x="650" y="542" font-size="14" fill="#6f8279">Illustrative creditor mix</text>

    <rect x="58" y="477" width="270" height="64" rx="32" fill="#164c40"/>
    <text x="86" y="517" font-size="24" font-weight="600" fill="#ffffff">playdebtle.com</text>
    <path d="M288 502l8 8-8 8m-10-8h18" fill="none" stroke="#77c4ad" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>
    <text x="61" y="576" font-size="17" fill="#6f8279">Built on real World Bank debt data</text>
  </g>
</svg>`;
await mkdir('design', { recursive: true });
await mkdir('public/og', { recursive: true });
await writeFile('design/debtle-social-v1.svg', svg);
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
  await page.setContent(`<style>html,body{margin:0;width:1200px;height:630px;overflow:hidden}svg{display:block}</style>${svg}`);
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: 'public/og/debtle-social-v1.png', type: 'png' });
  console.log('Rendered public/og/debtle-social-v1.png (1200 × 630) and editable design/debtle-social-v1.svg');
} finally {
  await browser.close();
}
