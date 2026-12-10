import { dailyPuzzle, puzzleDate } from '../src/game/daily.js';
import { privateKey, validPuzzleId, validateSubmission } from './results-validation.js';
import type { ResultsStore } from './results-store.js';

export interface ResultsDependencies {
  store: ResultsStore;
  secret: string;
  allowedOrigins: string[];
  now?: () => Date;
  onError?: () => void;
}
function json(body: unknown, status = 200, extra: Record<string, string> = {}) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...extra } });
}
export async function handleDailyResults(request: Request, deps: ResultsDependencies): Promise<Response> {
  if (!['GET', 'POST'].includes(request.method)) return json({ error: 'method_not_allowed' }, 405, { Allow: 'GET, POST' });
  const now = deps.now?.() ?? new Date();
  try {
    if (request.method === 'GET') {
      const id = new URL(request.url).searchParams.get('puzzleId') ?? dailyPuzzle(puzzleDate(now)).id;
      if (!validPuzzleId(id, now)) return json({ error: 'invalid_puzzle' }, 400);
      return json(await deps.store.summary(id, now), 200, { 'Cache-Control': 'public, max-age=0, s-maxage=60, stale-while-revalidate=30' });
    }
    const origin = request.headers.get('origin');
    if (!origin || !deps.allowedOrigins.includes(origin) || request.headers.get('sec-fetch-site') === 'cross-site') return json({ error: 'origin_not_allowed' }, 403);
    if (!request.headers.get('content-type')?.toLowerCase().startsWith('application/json')) return json({ error: 'json_required' }, 415);
    const raw = await request.text();
    if (new TextEncoder().encode(raw).byteLength > 2048) return json({ error: 'request_too_large' }, 413);
    let body: unknown;
    try { body = JSON.parse(raw); } catch { return json({ error: 'invalid_json' }, 400); }
    const submission = validateSubmission(body, now);
    if (!submission) return json({ error: 'invalid_result' }, 422);
    if (deps.secret.length < 32) throw new Error('Missing result secret');
    const ip = request.headers.get('x-vercel-forwarded-for')?.split(',')[0].trim() || 'local';
    const rateKey = privateKey(deps.secret, 'rate', `${puzzleDate(now)}:${ip}`);
    if (!await deps.store.allowSubmission(rateKey, now)) return json({ error: 'rate_limited' }, 429, { 'Retry-After': '60' });
    const participantKey = privateKey(deps.secret, 'participant', `${submission.puzzleId}:${submission.playerId}`);
    const summary = await deps.store.record(submission.puzzleId, participantKey, submission.outcome, now);
    if (summary.recordedOutcome !== submission.outcome) return json({ error: 'result_already_recorded', ...summary }, 409);
    return json(summary);
  } catch {
    // Do not log connection strings, IPs, identifiers or submitted guesses.
    deps.onError?.();
    return json({ error: 'comparison_unavailable' }, 503, { 'Retry-After': '30' });
  }
}
