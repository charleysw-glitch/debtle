// @vitest-environment node
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import handler from '../api/daily-results';
import { neonResultsStore } from '../server/neon-results';
import { dailyPuzzle } from '../src/game/daily';
import pool from '../src/data/daily-pool-v1.json';

vi.mock('../server/neon-results', () => ({ neonResultsStore: vi.fn() }));
const puzzle = dailyPuzzle('2026-12-11');
const guesses = [pool.countries.find(id => id !== puzzle.answer)!, puzzle.answer];
const summary = { puzzleId: puzzle.id, counts: [0, 1, 1, 0, 0, 0, 0], total: 2, updatedAt: '2026-12-11T18:00:00Z', recordedOutcome: 2 as const };
const store = {
  allowSubmission: vi.fn().mockResolvedValue(true),
  record: vi.fn().mockResolvedValue(summary),
  summary: vi.fn().mockResolvedValue(summary),
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-11T18:00:00Z'));
  vi.clearAllMocks();
  store.allowSubmission.mockResolvedValue(true);
  store.record.mockResolvedValue(summary);
  store.summary.mockResolvedValue(summary);
  vi.stubEnv('DATABASE_URL', 'postgresql://test-only');
  vi.stubEnv('RESULTS_HASH_SECRET', 'test-only-stable-secret-at-least-32-characters');
  vi.stubEnv('VERCEL_ENV', 'production');
  vi.stubEnv('VERCEL_URL', 'debtle-test-deployment.vercel.app');
  vi.stubEnv('VERCEL_BRANCH_URL', 'debtle-git-test-branch.vercel.app');
  vi.stubEnv('VERCEL_PROJECT_PRODUCTION_URL', 'debtle-five.vercel.app');
  vi.mocked(neonResultsStore).mockReturnValue(store);
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); });

async function submit(origin: string, extraHeaders: Record<string, string> = {}) {
  const req = {
    method: 'POST', url: '/api/daily-results',
    headers: { origin, 'content-type': 'application/json', 'sec-fetch-site': 'same-origin', 'x-vercel-forwarded-for': '192.0.2.1', ...extraHeaders },
    body: { puzzleId: puzzle.id, playerId: '12345678-1234-4234-8234-123456789abc', guesses },
  } as unknown as VercelRequest;
  const result = { status: 0, body: undefined as unknown };
  const response = {
    setHeader: vi.fn(),
    status(code: number) { result.status = code; return response; },
    send(body: string) { result.body = JSON.parse(body); return response; },
    json(body: unknown) { result.body = body; return response; },
  };
  await handler(req, response as unknown as VercelResponse);
  return result;
}

describe('deployed result handler origins', () => {
  it.each([
    'https://playdebtle.com', 'https://www.playdebtle.com',
    'https://debtle-five.vercel.app', 'https://debtle-charleysw-glitch.vercel.app',
    'https://debtle-git-main-charleysw-glitch.vercel.app',
    'https://debtle-test-deployment.vercel.app', 'https://debtle-git-test-branch.vercel.app',
  ])('records a two-guess finish from %s', async origin => {
    // The legacy alias must work even when Vercel names another production URL.
    vi.stubEnv('VERCEL_PROJECT_PRODUCTION_URL', 'playdebtle.com');
    const result = await submit(origin);
    expect(result).toEqual({ status: 200, body: summary });
    expect(store.record).toHaveBeenCalledWith(puzzle.id, expect.stringMatching(/^[0-9a-f]{64}$/), 2, expect.any(Date));
  });
  it.each([
    'https://unrelated.vercel.app', 'https://debtle-five.vercel.app.evil.example',
    'https://playdebtle.com.evil.example', 'http://playdebtle.com',
  ])('rejects an unrelated origin %s without writing', async origin => {
    expect((await submit(origin, { host: 'playdebtle.com', 'x-forwarded-host': 'playdebtle.com' })).status).toBe(403);
    expect(store.record).not.toHaveBeenCalled();
  });
  it('continues rejecting explicitly cross-site submissions', async () => {
    expect((await submit('https://debtle-five.vercel.app', { 'sec-fetch-site': 'cross-site' })).status).toBe(403);
    expect(store.record).not.toHaveBeenCalled();
  });
});
