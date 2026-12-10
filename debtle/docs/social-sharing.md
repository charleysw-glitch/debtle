# Debtle social sharing card

Social sharing metadata and artwork for https://playdebtle.com/.

## Design

The 1200 × 630 PNG uses Debtle's existing favicon, background and creditor-category colors. It repeats the game's headline, explains the six-guess daily format, and includes playdebtle.com. The chart uses deliberately invented shares (35% World Bank, 25% China, 20% bondholders, 10% IMF and 10% other lenders). It does not read the daily puzzle or any country data. The caption identifies the chart as illustrative.

- Production image: `public/og/debtle-social-v1.png`
- Editable vector: `design/debtle-social-v1.svg`
- Generator: `scripts/render-social-card.mjs`
- HTML metadata: `index.html`

Only `index.html` and the PNG are required to ship the feature. Vite copies the PNG from `public/` into `dist/og/`. No new dependency or runtime image generation is required. The other files are editing and verification aids.

The generator uses the existing d3-hierarchy and Playwright dependencies. To regenerate, run `npx playwright install chromium`, then `node scripts/render-social-card.mjs`. Alternatively set `CHROMIUM_PATH` to an installed Chromium executable. Fonts follow the game's Inter/sans and Georgia/serif styling, with local fallbacks; the checked-in PNG is stable across deployment hosts, while regenerating with different installed fonts can change typography.

## Verify before deployment

From the `debtle/` project directory:

```sh
npm ci
npm run build
node scripts/check-social-preview.mjs
npm run preview -- --port 4173
```

Open `http://localhost:4173/og/debtle-social-v1.png` to inspect the exact exported card. View page source at `http://localhost:4173/` to confirm the tags are in the initial HTML. The checker confirms metadata consistency, canonical/image URLs, PNG signature, dimensions and file size in the production build. This local check cannot confirm social-platform rendering.

## Verify after an approved deployment

```sh
node scripts/check-social-preview.mjs https://playdebtle.com/
```

This fetches the page and the declared image URL with a Twitterbot user agent, checking HTTP status, content type, metadata and image dimensions. It does not inspect robots.txt or prove the real crawler is allowed by a firewall.

1. Open https://playdebtle.com/og/debtle-social-v1.png in a signed-out browser. It must be publicly accessible.
2. Paste https://playdebtle.com/ into [LinkedIn Post Inspector](https://www.linkedin.com/post-inspector/) and inspect the card. LinkedIn documents this as the way to refresh cached preview information for new posts: [official instructions](https://www.linkedin.com/help/linkedin/answer/a6269011).
3. Paste the link into a new X post draft and inspect any generated card without publishing the draft. Platform layouts and crops vary; the PNG has generous outer margins.
4. If a platform still shows an old card, allow for caching and recheck with that platform's preview tools. On a future design change, use a new image filename (for example `debtle-social-v2.png`) and update both image tags together. This makes the image URL distinct but does not guarantee immediate page-cache refresh.

The Open Graph fields follow the [Open Graph protocol](https://ogp.me/), including an absolute image URL, type, dimensions and image alt text. The HTML also explicitly sets `twitter:card` to `summary_large_image`, plus title, description, image and alt text. No social account handle is assumed.

On a temporary preview domain, canonical and image metadata still intentionally point to playdebtle.com. Review its local image by pathname; complete end-to-end platform checks after the approved production deployment.
