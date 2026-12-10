import { isDailySummary } from './comparison';
import type { DailySummary, Outcome, RecordedSummary } from './comparison';

const PLAYER_KEY = 'debtle:comparison-player:v1';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export class ComparisonError extends Error {
  constructor(public code: 'unavailable' | 'storage' | 'conflict' | 'rate_limited') { super(code); }
}
function playerId(): string {
  try {
    const current = localStorage.getItem(PLAYER_KEY);
    if (current && UUID.test(current)) return current;
    const id = crypto.randomUUID();
    localStorage.setItem(PLAYER_KEY, id);
    return id;
  } catch {
    // Without stable storage, repeated visits would produce duplicate results.
    throw new ComparisonError('storage');
  }
}
async function request(url: string, options: RequestInit, signal: AbortSignal) {
  const controller = new AbortController();
  const abort = () => controller.abort();
  signal.addEventListener('abort', abort, { once: true });
  if (signal.aborted) controller.abort();
  const timeout = window.setTimeout(abort, 12000);
  try {
    const response = await fetch(url, { ...options, credentials: 'same-origin', signal: controller.signal });
    if (!response.ok) throw new ComparisonError(response.status === 409 ? 'conflict' : response.status === 429 ? 'rate_limited' : 'unavailable');
    return await response.json() as unknown;
  } finally {
    window.clearTimeout(timeout);
    signal.removeEventListener('abort', abort);
  }
}
export async function recordDailyResult(puzzleId: string, guesses: string[], outcome: Outcome, signal: AbortSignal): Promise<RecordedSummary> {
  const data = await request('/api/daily-results', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ puzzleId, playerId: playerId(), guesses }),
  }, signal);
  if (!isDailySummary(data, puzzleId) || !('recordedOutcome' in data) || data.recordedOutcome !== outcome || data.counts[outcome - 1] < 1) throw new ComparisonError('unavailable');
  return data as RecordedSummary;
}
export async function getDailySummary(puzzleId: string, signal: AbortSignal): Promise<DailySummary> {
  const data = await request(`/api/daily-results?puzzleId=${encodeURIComponent(puzzleId)}`, {}, signal);
  if (!isDailySummary(data, puzzleId)) throw new ComparisonError('unavailable');
  return data;
}
