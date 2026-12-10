// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createResultsStore } from '../server/results-store';
import { handleDailyResults } from '../server/daily-results';
import { privateKey, validateSubmission } from '../server/results-validation';
import { dailyPuzzle } from '../src/game/daily';
import pool from '../src/data/daily-pool-v1.json';

const now = new Date('2026-12-10T17:00:00Z');
const puzzle = dailyPuzzle('2026-12-10');
const wrong = pool.countries.filter(id => id !== puzzle.answer).slice(0, 6);
const secret = 'test-only-secret-with-at-least-thirty-two-characters';
const db = new PGlite();
const store = createResultsStore({
  query: async ({ text, params }) => (await db.query<Record<string, unknown>>(text, params)).rows,
  transaction: statements => db.transaction(async tx => {
    const results: Record<string, unknown>[][] = [];
    for (const { text, params } of statements) results.push((await tx.query<Record<string, unknown>>(text, params)).rows);
    return results;
  }),
});
const deps = { store, secret, allowedOrigins: ['https://playdebtle.com'], now: () => now };
function payload(guesses = [puzzle.answer], playerId = randomUUID()) { return { playerId, puzzleId: puzzle.id, guesses }; }
function post(body: unknown, headers: Record<string, string> = {}) {
  return new Request('https://playdebtle.com/api/daily-results', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'https://playdebtle.com', 'x-vercel-forwarded-for': '192.0.2.1', ...headers }, body: JSON.stringify(body) });
}
beforeAll(async () => { await db.exec(await readFile(new URL('../migrations/001_daily_results.sql', import.meta.url), 'utf8')); }, 30000);
beforeEach(async () => { await db.exec('TRUNCATE debtle_daily_results, debtle_submission_limits'); });
afterAll(async () => { await db.close(); });

describe('validated daily submissions', () => {
  it('derives outcomes from guesses instead of trusting reported scores', () => {
    expect(validateSubmission({ ...payload([wrong[0], puzzle.answer]), outcome: 1 }, now)?.outcome).toBe(2);
    expect(validateSubmission(payload(wrong), now)?.outcome).toBe(7);
    expect(validateSubmission(payload([...wrong.slice(0, 5), puzzle.answer]), now)?.outcome).toBe(6);
  });
  it.each([
    { guesses: [] }, { guesses: [wrong[0]] }, { guesses: [wrong[0], wrong[0], puzzle.answer] },
    { guesses: ['XXX', puzzle.answer] }, { guesses: [puzzle.answer, wrong[0]] },
    { guesses: [...wrong, puzzle.answer] }, { playerId: 'not-a-uuid' },
    { puzzleId: 'practice-123' }, { puzzleId: dailyPuzzle('2026-12-11').id },
    { puzzleId: dailyPuzzle('2026-12-08').id }, { puzzleId: 'wrong-version:2026-12-10' },
  ])('rejects incomplete, invalid or ineligible results: %j', invalid => {
    expect(validateSubmission({ ...payload(), ...invalid }, now)).toBeNull();
  });
  it('accepts a previous-day completion crossing the Eastern midnight boundary', () => {
    const yesterday = dailyPuzzle('2026-12-09');
    expect(validateSubmission({ ...payload([yesterday.answer]), puzzleId: yesterday.id }, new Date('2026-12-10T05:00:01Z'))?.outcome).toBe(1);
    expect(validateSubmission(payload(), new Date('2026-12-10T04:59:59Z'))).toBeNull();
  });
  it('produces different stored identifiers across puzzles and key purposes', () => {
    expect(privateKey(secret, 'participant', 'a:player')).not.toBe(privateKey(secret, 'participant', 'b:player'));
    expect(privateKey(secret, 'rate', 'a:player')).not.toBe(privateKey(secret, 'participant', 'a:player'));
  });
});

describe('real Postgres SQL and HTTP behavior', () => {
  it('counts a finish once through concurrent refresh/retry submissions', async () => {
    const body = payload([wrong[0], wrong[1], puzzle.answer]);
    const responses = await Promise.all(Array.from({ length: 5 }, () => handleDailyResults(post(body), deps)));
    expect(responses.every(r => r.status === 200)).toBe(true);
    const summary = await responses[4].json();
    expect(summary).toMatchObject({ total: 1, recordedOutcome: 3, counts: [0, 0, 1, 0, 0, 0, 0] });
    const records = (await db.query('SELECT * FROM debtle_daily_results')).rows;
    expect(records).toHaveLength(1);
    expect(JSON.stringify(records)).not.toContain(body.playerId);
    expect(JSON.stringify(summary)).not.toContain(puzzle.answer);
  });
  it('never replaces a browser’s first result with a better score', async () => {
    const id = randomUUID();
    await handleDailyResults(post(payload(wrong, id)), deps);
    const response = await handleDailyResults(post(payload([puzzle.answer], id)), deps);
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ total: 1, recordedOutcome: 7, counts: [0, 0, 0, 0, 0, 0, 1] });
  });
  it('separates six-guess solves from unsolved and partitions by puzzle', async () => {
    await handleDailyResults(post(payload([...wrong.slice(0, 5), puzzle.answer])), deps);
    await handleDailyResults(post(payload(wrong)), deps);
    const previous = dailyPuzzle('2026-12-09');
    await handleDailyResults(post({ ...payload([previous.answer]), puzzleId: previous.id }), deps);
    const response = await handleDailyResults(new Request(`https://playdebtle.com/api/daily-results?puzzleId=${puzzle.id}`), deps);
    expect(await response.json()).toMatchObject({ total: 2, counts: [0, 0, 0, 0, 0, 1, 1] });
    expect(response.headers.get('cache-control')).toContain('s-maxage=60');
  });
  it('returns empty counts for a new day without fabricating player data', async () => {
    expect(await store.summary(puzzle.id, now)).toMatchObject({ total: 0, counts: [0, 0, 0, 0, 0, 0, 0] });
  });
  it('enforces rate limits atomically and permits the next minute', async () => {
    const key = privateKey(secret, 'rate', 'test');
    for (let i = 0; i < 60; i++) expect(await store.allowSubmission(key, now)).toBe(true);
    expect(await store.allowSubmission(key, now)).toBe(false);
    expect(await store.allowSubmission(key, new Date(now.getTime() + 60000))).toBe(true);
  });
  it('removes expired limiter keys without removing game results', async () => {
    const key = privateKey(secret, 'rate', 'old');
    await store.allowSubmission(key, new Date(now.getTime() - 49 * 3600000));
    await handleDailyResults(post(payload()), deps);
    expect((await db.query('SELECT * FROM debtle_submission_limits WHERE key = $1', [key])).rows).toHaveLength(0);
    expect((await store.summary(puzzle.id, now)).total).toBe(1);
  });
  it('rejects cross-origin, invalid media, oversized, unsupported and future requests', async () => {
    expect((await handleDailyResults(post(payload(), { Origin: 'https://evil.example' }), deps)).status).toBe(403);
    expect((await handleDailyResults(post(payload(), { 'Content-Type': 'text/plain' }), deps)).status).toBe(415);
    expect((await handleDailyResults(post({ ...payload(), padding: 'x'.repeat(3000) }), deps)).status).toBe(413);
    expect((await handleDailyResults(new Request('https://playdebtle.com/api/daily-results', { method: 'DELETE' }), deps)).status).toBe(405);
    expect((await handleDailyResults(new Request('https://playdebtle.com/api/daily-results?puzzleId=future'), deps)).status).toBe(400);
    expect((await store.summary(puzzle.id, now)).total).toBe(0);
  });
  it('returns a generic uncached error if the database is unavailable', async () => {
    const broken = { ...store, summary: async () => { throw new Error('postgresql://private-password'); } };
    const response = await handleDailyResults(new Request('https://playdebtle.com/api/daily-results'), { ...deps, store: broken });
    expect(response.status).toBe(503);
    expect(await response.text()).not.toContain('private-password');
    expect(response.headers.get('cache-control')).toBe('no-store');
  });
});
