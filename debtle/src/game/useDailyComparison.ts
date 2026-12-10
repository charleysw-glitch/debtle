import { useEffect, useState } from 'react';
import { ComparisonError, getDailySummary, recordDailyResult } from './comparison-api';
import type { DailySummary, Outcome } from './comparison';

type State = { status: 'loading' | 'ready' | 'error'; data?: DailySummary; error?: ComparisonError['code']; stale?: boolean };
export function useDailyComparison(puzzleId: string, guesses: string[], outcome: Outcome) {
  const [state, setState] = useState<State>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const guessKey = guesses.join(',');
  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    setState({ status: 'loading' });
    async function submit(retried = false) {
      try {
        const data = await recordDailyResult(puzzleId, guessKey.split(','), outcome, controller.signal);
        if (!controller.signal.aborted) setState({ status: 'ready', data });
      } catch (error) {
        if (controller.signal.aborted) return;
        const code = error instanceof ComparisonError ? error.code : 'unavailable';
        if (code === 'unavailable' && !retried) {
          timer = setTimeout(() => { void submit(true); }, 1500);
          return;
        }
        setState({ status: 'error', error: code });
        try {
          const data = await getDailySummary(puzzleId, controller.signal);
          if (!controller.signal.aborted) setState({ status: 'error', error: code, data });
        } catch { /* The saved game remains usable when comparisons are offline. */ }
      }
    }
    void submit();
    const online = () => setAttempt(n => n + 1);
    window.addEventListener('online', online);
    return () => { controller.abort(); clearTimeout(timer); window.removeEventListener('online', online); };
  }, [puzzleId, guessKey, outcome, attempt]);

  useEffect(() => {
    if (state.status !== 'ready') return;
    const controller = new AbortController();
    let busy = false;
    const refresh = async () => {
      if (document.visibilityState === 'hidden' || busy) return;
      busy = true;
      try {
        const data = await getDailySummary(puzzleId, controller.signal);
        if (!controller.signal.aborted) setState(previous => {
          // A cached GET may lag behind the uncached successful POST.
          if (previous.status !== 'ready' || !previous.data || data.total < previous.data.total) return previous;
          return { status: 'ready', data, stale: false };
        });
      } catch {
        if (!controller.signal.aborted) setState(previous => previous.status === 'ready' ? { ...previous, stale: true } : previous);
      } finally { busy = false; }
    };
    const interval = setInterval(() => { void refresh(); }, 60000);
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      controller.abort(); clearInterval(interval);
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [puzzleId, state.status]);
  return { ...state, retry: () => setAttempt(n => n + 1) };
}
