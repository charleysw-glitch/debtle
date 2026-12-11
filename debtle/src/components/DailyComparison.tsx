import { ChartNoAxesColumnIncreasing, RefreshCw } from 'lucide-react';
import { compareResult, MIN_COMPARISON_RESULTS, outcomeFor } from '../game/comparison';
import type { Progress } from '../types';
import type { DailySummary, Outcome } from '../game/comparison';
import { useDailyComparison } from '../game/useDailyComparison';

export function ComparisonChart({ summary, outcome }: { summary: DailySummary; outcome: Outcome }) {
  const maximum = Math.max(1, ...summary.counts);
  return <ol className="comparison-chart" aria-label="Today's completed games by number of guesses">
    {summary.counts.map((count, i) => {
      const selected = outcome === i + 1;
      const label = i === 6 ? 'Unsolved' : `${i + 1} ${i === 0 ? 'guess' : 'guesses'}`;
      const percent = summary.total ? Math.round(count / summary.total * 100) : 0;
      return <li key={i} className={selected ? 'is-you' : ''} aria-label={`${label}: ${count} completed games, ${percent} percent.${selected ? ' Your result.' : ''}`}>
        <div className="comparison-column" aria-hidden="true"><span className="comparison-percent">{percent}%</span><div className="comparison-bar" style={{ height: count ? `${Math.max(4, count / maximum * 110)}px` : '0px' }} /></div>
        <span className="comparison-label" aria-hidden="true">{i === 6 ? 'Unsolved' : i + 1}</span>
        <span className="comparison-you" aria-hidden="true">{selected ? 'YOU' : '\u00a0'}</span>
      </li>;
    })}
  </ol>;
}

function CompletedComparison({ puzzleId, progress, outcome }: { puzzleId: string; progress: Progress; outcome: Outcome }) {
  const result = useDailyComparison(puzzleId, progress.guesses, outcome);
  const comparison = result.status === 'ready' && result.data ? compareResult(result.data, outcome) : null;
  const errorText = result.error === 'storage' ? 'Browser storage is unavailable, so we cannot count your result reliably.'
    : result.error === 'conflict' ? 'A different result has already been counted for this browser today.'
      : result.error === 'rate_limited' ? 'Too many requests. Please wait a minute before trying again.'
        : 'We couldn’t confirm your result in today’s comparison. Your saved game is unchanged. Please retry.';
  return <section className="daily-comparison" aria-labelledby="daily-comparison-heading" aria-busy={result.status === 'loading'}>
    <div className="comparison-heading"><ChartNoAxesColumnIncreasing size={18} aria-hidden="true"/><h3 id="daily-comparison-heading">How you compare today</h3></div>
    <div className="comparison-message" aria-live="polite">
      {result.status === 'loading' && <p className="comparison-muted">Adding your result to today’s comparison…</p>}
      {result.status === 'error' && <p className="comparison-muted">{errorText}</p>}
      {comparison && <><p className="comparison-headline">{outcome === 7 ? <>{comparison.tiedPercent}% also went unsolved</> : <>Better than <strong>{comparison.betterPercent}%</strong></>}</p><p className="comparison-muted">{outcome === 7 ? 'of other completed games today.' : <>of other completed games today. <strong>{comparison.tiedPercent}%</strong> matched your result.</>}</p></>}
      {result.status === 'ready' && !comparison && <><p className="comparison-headline">You’re among today’s first players.</p><p className="comparison-muted">Your result is counted. Your percentile ranking will appear after {MIN_COMPARISON_RESULTS} completed games.</p></>}
    </div>
    {result.status === 'ready' && result.data && <><ComparisonChart summary={result.data} outcome={outcome}/><p className="comparison-sample">{result.data.total.toLocaleString()} completed {result.data.total === 1 ? 'game' : 'games'}{result.stale ? ' · Last available totals' : ' · Updates throughout the day'}</p></>}
    {result.status === 'error' && result.error !== 'storage' && result.error !== 'conflict' && <button className="comparison-retry" onClick={result.retry}><RefreshCw size={13} aria-hidden="true"/>Retry comparison</button>}
    <details className="comparison-explainer"><summary>How is this calculated?</summary><p>Daily Challenge finishes only, including games that ended unsolved. Fewer guesses rank higher; a solve in six ranks above unsolved. Your own result is excluded from the percentage comparison, and ties are shown separately. Unfinished games and Practice Mode are excluded. One result per browser and daily puzzle.</p></details>
  </section>;
}

export default function DailyComparison({ puzzleId, progress }: { puzzleId: string; progress: Progress }) {
  const outcome = outcomeFor(progress);
  return outcome ? <CompletedComparison key={puzzleId} puzzleId={puzzleId} progress={progress} outcome={outcome}/> : null;
}
