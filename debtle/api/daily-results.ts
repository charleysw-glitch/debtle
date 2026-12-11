import type { VercelRequest, VercelResponse } from '@vercel/node';
import { handleDailyResults } from '../server/daily-results.js';
import { neonResultsStore } from '../server/neon-results.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const connection = process.env.DATABASE_URL;
  const secret = process.env.RESULTS_HASH_SECRET;
  if (!connection || !secret || secret.length < 32) {
    res.setHeader('Cache-Control', 'no-store');
    return res.status(503).json({ error: 'comparison_unavailable' });
  }
  const headers = new Headers();
  for (const [key, value] of Object.entries(req.headers)) if (value) headers.set(key, Array.isArray(value) ? value.join(',') : value);
  const method = req.method || 'GET';
  const body = ['GET', 'HEAD'].includes(method) ? undefined : typeof req.body === 'string' ? req.body : JSON.stringify(req.body ?? null);
  // Keep the original shared links working as well as the custom domain.
  // Vercel's system variables do not include every alias attached to a project.
  const origins = [
    'https://playdebtle.com', 'https://www.playdebtle.com',
    'https://debtle-five.vercel.app', 'https://debtle-charleysw-glitch.vercel.app',
    'https://debtle-git-main-charleysw-glitch.vercel.app',
  ];
  for (const host of [process.env.VERCEL_URL, process.env.VERCEL_BRANCH_URL, process.env.VERCEL_PROJECT_PRODUCTION_URL]) if (host) origins.push(`https://${host}`);
  if (!process.env.VERCEL_ENV) origins.push('http://localhost:3000', 'http://localhost:5173', 'http://127.0.0.1:5173');
  try {
    const response = await handleDailyResults(new Request(new URL(req.url || '/api/daily-results', 'https://playdebtle.com'), { method, headers, body }), {
      store: neonResultsStore(connection), secret, allowedOrigins: origins,
      onError: () => console.error('Daily comparison request failed'),
    });
    response.headers.forEach((value, key) => res.setHeader(key, value));
    return res.status(response.status).send(await response.text());
  } catch {
    console.error('Daily comparison handler failed');
    res.setHeader('Cache-Control', 'no-store');
    return res.status(503).json({ error: 'comparison_unavailable' });
  }
}
