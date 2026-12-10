import type { Progress } from '../types';

export const MIN_COMPARISON_RESULTS = 20;
export type Outcome = 1 | 2 | 3 | 4 | 5 | 6 | 7;
export interface DailySummary {
  puzzleId: string;
  counts: number[];
  total: number;
  updatedAt: string;
}
export interface RecordedSummary extends DailySummary { recordedOutcome: Outcome }

export function outcomeFor(progress: Progress): Outcome | null {
  if (progress.status === 'lost' && progress.guesses.length === 6) return 7;
  if (progress.status === 'won' && progress.guesses.length >= 1 && progress.guesses.length <= 6) return progress.guesses.length as Outcome;
  return null;
}

export function isDailySummary(value: unknown, puzzleId: string): value is DailySummary {
  if (!value || typeof value !== 'object') return false;
  const s = value as DailySummary;
  return s.puzzleId === puzzleId && Array.isArray(s.counts) && s.counts.length === 7
    && s.counts.every(n => Number.isSafeInteger(n) && n >= 0)
    && Number.isSafeInteger(s.total) && s.total === s.counts.reduce((a, b) => a + b, 0)
    && typeof s.updatedAt === 'string' && Number.isFinite(Date.parse(s.updatedAt));
}

/** Compare with other completed games: remove this player's own recorded result. */
export function compareResult(summary: DailySummary, outcome: Outcome) {
  if (summary.total < MIN_COMPARISON_RESULTS || summary.counts[outcome - 1] < 1) return null;
  const others = summary.total - 1;
  const worse = summary.counts.slice(outcome).reduce((a, b) => a + b, 0);
  const tied = summary.counts[outcome - 1] - 1;
  return { others, worse, tied, betterPercent: Math.floor(worse / others * 100), tiedPercent: Math.round(tied / others * 100) };
}
