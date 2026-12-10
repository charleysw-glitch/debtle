// From debtle/: node scripts/check-social-preview.mjs [https://playdebtle.com/]
// No argument checks the production build in dist/ without deploying anything.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const target = process.argv[2];
const canonical = 'https://playdebtle.com/';
async function get(url, type) {
  const response = await fetch(url, {
    headers: { 'User-Agent': 'Twitterbot/1.0' },
    signal: AbortSignal.timeout(20000),
  });
  assert.equal(response.status, 200, `${url}: HTTP ${response.status}`);
  assert.ok(response.headers.get('content-type')?.includes(type), `${url}: expected ${type}`);
  assert.ok(!/noindex|noimageindex|none/i.test(response.headers.get('x-robots-tag') || ''), 'Restrictive X-Robots-Tag');
  return Buffer.from(await response.arrayBuffer());
}
const html = target ? (await get(target, 'text/html')).toString() : await readFile('dist/index.html', 'utf8');
const head = html.match(/<head\b[^>]*>([\s\S]*?)<\/head>/i)?.[1];
assert.ok(head, 'Missing static <head>');
const attrs = tag => Object.fromEntries([...tag.matchAll(/([\w:-]+)\s*=\s*["']([^"']*)["']/g)].map(m => [m[1], m[2]]));
const meta = new Map();
for (const tag of head.matchAll(/<meta\b[^>]*>/gi)) {
  const a = attrs(tag[0]);
  const key = a.property || a.name;
  if (!key) continue;
  assert.ok(!meta.has(key), `Duplicate ${key}`);
  meta.set(key, a.content);
}
const expected = {
  'og:type': 'website', 'og:site_name': 'Debtle', 'og:url': canonical,
  'og:image': `${canonical}og/debtle-social-v1.png`,
  'og:image:type': 'image/png', 'og:image:width': '1200', 'og:image:height': '630',
  'twitter:card': 'summary_large_image',
};
for (const [key, value] of Object.entries(expected)) assert.equal(meta.get(key), value, key);
const title = head.match(/<title>(.*?)<\/title>/s)?.[1];
assert.ok(title?.includes('Debtle'));
assert.equal(meta.get('og:title'), title);
assert.equal(meta.get('twitter:title'), title);
assert.ok(meta.get('description')?.length > 20);
assert.equal(meta.get('og:description'), meta.get('description'));
assert.equal(meta.get('twitter:description'), meta.get('description'));
assert.equal(meta.get('twitter:image'), meta.get('og:image'));
assert.ok(meta.get('og:image:alt')?.length > 20);
assert.equal(meta.get('twitter:image:alt'), meta.get('og:image:alt'));
assert.ok(!/noindex|noimageindex|none/i.test(meta.get('robots') || ''), 'Restrictive robots metadata');
const links = [...head.matchAll(/<link\b[^>]*>/gi)].map(m => attrs(m[0]));
assert.equal(links.filter(a => a.rel === 'canonical').length, 1);
assert.equal(links.find(a => a.rel === 'canonical').href, canonical);
const imageUrl = new URL(meta.get('og:image'));
assert.equal(imageUrl.protocol, 'https:');
const image = target ? await get(imageUrl, 'image/png') : await readFile(resolve('dist', `.${imageUrl.pathname}`));
assert.ok(image.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])), 'Not a PNG');
assert.equal(image.readUInt32BE(16), 1200);
assert.equal(image.readUInt32BE(20), 630);
assert.ok(image.length < 5_000_000, 'Image exceeds 5 MB');
console.log(`PASS: ${target || 'dist/index.html'} — static OG + X tags, canonical URL, matching copy/alt, PNG 1200 × 630 (${Math.round(image.length / 1024)} KB).`);
if (target) console.log('The declared image URL was fetched as Twitterbot. Check actual platform rendering separately; robots.txt and platform caches are not evaluated here.');
