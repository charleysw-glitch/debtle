import type { DailySummary, Outcome, RecordedSummary } from '../src/game/comparison.js';

export interface Statement { text: string; params: unknown[] }
export interface SqlExecutor {
  query(statement: Statement): Promise<Record<string, unknown>[]>;
  transaction(statements: Statement[]): Promise<Record<string, unknown>[][]>;
}
export interface ResultsStore {
  allowSubmission(key: string, now: Date): Promise<boolean>;
  record(puzzleId: string, participantKey: string, outcome: Outcome, now: Date): Promise<RecordedSummary>;
  summary(puzzleId: string, now: Date): Promise<DailySummary>;
}
const aggregate = (puzzleId: string): Statement => ({
  text: 'SELECT outcome, count(*)::int AS count FROM debtle_daily_results WHERE puzzle_id = $1 GROUP BY outcome', params: [puzzleId],
});
function summaryFrom(rows: Record<string, unknown>[], puzzleId: string, now: Date): DailySummary {
  const counts = Array<number>(7).fill(0);
  for (const row of rows) counts[Number(row.outcome) - 1] = Number(row.count);
  return { puzzleId, counts, total: counts.reduce((a, b) => a + b, 0), updatedAt: now.toISOString() };
}

export function createResultsStore(db: SqlExecutor): ResultsStore {
  return {
    async allowSubmission(key, now) {
      const bucket = Math.floor(now.getTime() / 60000);
      const rows = await db.query({
        text: `WITH expired AS (DELETE FROM debtle_submission_limits WHERE expires_at < $4::timestamptz)
          INSERT INTO debtle_submission_limits (key, minute_bucket, hits, expires_at) VALUES ($1, $2, 1, $3)
          ON CONFLICT (key) DO UPDATE SET
            hits = CASE WHEN debtle_submission_limits.minute_bucket = EXCLUDED.minute_bucket THEN debtle_submission_limits.hits + 1 ELSE 1 END,
            minute_bucket = EXCLUDED.minute_bucket, expires_at = EXCLUDED.expires_at
          WHERE debtle_submission_limits.minute_bucket <> EXCLUDED.minute_bucket OR debtle_submission_limits.hits < 60
          RETURNING hits`,
        params: [key, bucket, new Date(now.getTime() + 48 * 3600000).toISOString(), now.toISOString()],
      });
      return rows.length === 1;
    },
    async record(puzzleId, participantKey, outcome, now) {
      // Separate statements in one READ COMMITTED transaction are intentional:
      // after a concurrent ON CONFLICT wait, the SELECT sees the winning insert.
      const [, own, totals] = await db.transaction([
        { text: 'INSERT INTO debtle_daily_results (puzzle_id, participant_key, outcome) VALUES ($1, $2, $3) ON CONFLICT (puzzle_id, participant_key) DO NOTHING', params: [puzzleId, participantKey, outcome] },
        { text: 'SELECT outcome FROM debtle_daily_results WHERE puzzle_id = $1 AND participant_key = $2', params: [puzzleId, participantKey] },
        aggregate(puzzleId),
      ]);
      if (!own.length) throw new Error('Result was not recorded');
      return { ...summaryFrom(totals, puzzleId, now), recordedOutcome: Number(own[0].outcome) as Outcome };
    },
    async summary(puzzleId, now) { return summaryFrom(await db.query(aggregate(puzzleId)), puzzleId, now); },
  };
}
