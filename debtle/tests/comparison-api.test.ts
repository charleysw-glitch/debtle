import { describe, expect, it, vi } from 'vitest';
import { getDailySummary, recordDailyResult } from '../src/game/comparison-api';

const data = { puzzleId: 'today', recordedOutcome: 3, counts: [0,0,1,0,0,0,0], total: 1, updatedAt: '2026-12-10T17:00:00Z' };
describe('browser result submission', () => {
  it('reuses a persisted random browser ID across retries and reloads', async () => {
    const fetcher = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => Response.json(data));
    await recordDailyResult('today', ['KEN','GHA','BGD'], 3, new AbortController().signal);
    await recordDailyResult('today', ['KEN','GHA','BGD'], 3, new AbortController().signal);
    const payloads = fetcher.mock.calls.map(([, init]) => JSON.parse(init!.body as string));
    expect(payloads[0].playerId).toBe(payloads[1].playerId);
    expect(payloads[0]).not.toHaveProperty('outcome');
    expect(payloads[0]).toMatchObject({ puzzleId: 'today', guesses: ['KEN','GHA','BGD'] });
  });
  it('does not submit when persistent browser storage is blocked', async () => {
    const fetcher = vi.spyOn(globalThis, 'fetch');
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('blocked'); });
    await expect(recordDailyResult('today', ['KEN','GHA','BGD'], 3, new AbortController().signal)).rejects.toMatchObject({ code: 'storage' });
    expect(fetcher).not.toHaveBeenCalled();
  });
  it('rejects malformed or mismatched-puzzle responses', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () => Response.json({ ...data, puzzleId: 'yesterday' }));
    await expect(getDailySummary('today', new AbortController().signal)).rejects.toMatchObject({ code: 'unavailable' });
  });
});
