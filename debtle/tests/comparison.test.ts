import { describe, expect, it } from 'vitest';
import { compareResult, isDailySummary, outcomeFor } from '../src/game/comparison';

const summary = { puzzleId: 'test', counts: [5, 10, 25, 25, 15, 10, 10], total: 100, updatedAt: '2026-12-10T17:00:00Z' };
describe('daily comparison calculations', () => {
  it('excludes the player from the denominator and from ties', () => {
    expect(compareResult(summary, 3)).toEqual({ others: 99, worse: 60, tied: 24, betterPercent: 60, tiedPercent: 24 });
  });
  it('places a six-guess solve above unsolved and keeps loss ties distinct', () => {
    expect(compareResult(summary, 6)?.worse).toBe(10);
    expect(compareResult(summary, 7)).toMatchObject({ worse: 0, tied: 9, betterPercent: 0 });
  });
  it('withholds comparisons before 20 results and if own result is absent', () => {
    expect(compareResult({ ...summary, counts: [19, 0, 0, 0, 0, 0, 0], total: 19 }, 1)).toBeNull();
    expect(compareResult({ ...summary, counts: [20, 0, 0, 0, 0, 0, 0], total: 20 }, 2)).toBeNull();
    expect(compareResult({ ...summary, counts: [20, 0, 0, 0, 0, 0, 0], total: 20 }, 1)).toMatchObject({ betterPercent: 0, tiedPercent: 100 });
  });
  it('rejects inconsistent totals, negative counts and other puzzle responses', () => {
    expect(isDailySummary(summary, 'test')).toBe(true);
    expect(isDailySummary({ ...summary, total: 101 }, 'test')).toBe(false);
    expect(isDailySummary({ ...summary, counts: [-1, 0, 0, 0, 0, 0, 0], total: -1 }, 'test')).toBe(false);
    expect(isDailySummary(summary, 'tomorrow')).toBe(false);
  });
  it('does not submit unfinished progress or misclassify losses as six-guess wins', () => {
    expect(outcomeFor({ status: 'playing', guesses: ['GHA'] })).toBeNull();
    expect(outcomeFor({ status: 'won', guesses: Array(6).fill('GHA') })).toBe(6);
    expect(outcomeFor({ status: 'lost', guesses: Array(6).fill('GHA') })).toBe(7);
  });
});
