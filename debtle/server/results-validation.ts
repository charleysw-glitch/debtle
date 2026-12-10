import { createHmac } from 'node:crypto';
import pool from '../src/data/daily-pool-v1.json' with { type: 'json' };
import { addCalendarDays, dailyPuzzle, puzzleDate } from '../src/game/daily.js';
import type { Outcome } from '../src/game/comparison.js';

const countries = new Set(pool.countries);
export const PLAYER_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function validPuzzleId(id: unknown, now: Date): id is string {
  if (typeof id !== 'string') return false;
  const today = puzzleDate(now);
  // Yesterday is accepted for a finish/retry crossing midnight. Never accept
  // arbitrary historical results, practice games or future puzzle versions.
  return [today, addCalendarDays(today, -1)].some(date => dailyPuzzle(date).id === id);
}

export function validateSubmission(value: unknown, now: Date): { puzzleId: string; playerId: string; outcome: Outcome } | null {
  if (!value || typeof value !== 'object') return null;
  const v = value as { puzzleId?: unknown; playerId?: unknown; guesses?: unknown };
  if (!validPuzzleId(v.puzzleId, now) || typeof v.playerId !== 'string' || !PLAYER_ID_PATTERN.test(v.playerId)) return null;
  if (!Array.isArray(v.guesses) || v.guesses.length < 1 || v.guesses.length > 6
    || v.guesses.some(g => typeof g !== 'string' || !countries.has(g)) || new Set(v.guesses).size !== v.guesses.length) return null;
  const date = v.puzzleId.slice(v.puzzleId.lastIndexOf(':') + 1);
  const correctIndex = v.guesses.indexOf(dailyPuzzle(date).answer);
  if (correctIndex === -1 && v.guesses.length !== 6) return null;
  if (correctIndex !== -1 && correctIndex !== v.guesses.length - 1) return null;
  return { puzzleId: v.puzzleId, playerId: v.playerId.toLowerCase(), outcome: (correctIndex === -1 ? 7 : correctIndex + 1) as Outcome };
}

/** Different HMAC domains prevent linking rate-limit and per-puzzle result keys. */
export function privateKey(secret: string, purpose: string, value: string) {
  return createHmac('sha256', secret).update(`${purpose}:${value}`).digest('hex');
}
