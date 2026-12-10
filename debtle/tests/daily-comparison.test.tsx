import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import DailyComparison from '../src/components/DailyComparison';
import { ComparisonError, getDailySummary, recordDailyResult } from '../src/game/comparison-api';
import type { RecordedSummary } from '../src/game/comparison';

vi.mock('../src/game/comparison-api', async importOriginal => ({
  ...await importOriginal<typeof import('../src/game/comparison-api')>(), recordDailyResult: vi.fn(), getDailySummary: vi.fn(),
}));
const summary: RecordedSummary = { puzzleId: 'today', counts: [5, 10, 25, 25, 15, 10, 10], total: 100, updatedAt: '2026-12-10T17:00:00Z', recordedOutcome: 3 };
const progress = { status: 'won' as const, guesses: ['KEN', 'GHA', 'BGD'] };
beforeEach(() => {
  vi.mocked(recordDailyResult).mockReset().mockResolvedValue(summary);
  vi.mocked(getDailySummary).mockReset().mockResolvedValue(summary);
});
describe('daily comparison panel', () => {
  it('shows the real distribution, highlights the result and separates ties', async () => {
    render(<DailyComparison puzzleId="today" progress={progress}/>);
    await screen.findByText('Better than');
    expect(screen.getByText('60%')).toBeInTheDocument();
    expect(screen.getByText('24%')).toBeInTheDocument();
    expect(screen.getByRole('listitem', { name: /3 guesses: 25 completed games.*Your result/ })).toHaveClass('is-you');
    expect(screen.getAllByRole('listitem')).toHaveLength(7);
    expect(screen.getByText(/100 completed games/)).toBeInTheDocument();
  });
  it('does not reveal comparisons or send unfinished games', () => {
    render(<DailyComparison puzzleId="today" progress={{ ...progress, status: 'playing' }}/>);
    expect(screen.queryByText('How you compare today')).not.toBeInTheDocument();
    expect(recordDailyResult).not.toHaveBeenCalled();
  });
  it('shows small-sample counts without claiming a percentile', async () => {
    vi.mocked(recordDailyResult).mockResolvedValue({ ...summary, total: 1, counts: [0, 0, 1, 0, 0, 0, 0] });
    render(<DailyComparison puzzleId="today" progress={progress}/>);
    await screen.findByText('You’re among today’s first players.');
    expect(screen.queryByText('Better than')).not.toBeInTheDocument();
    expect(screen.getByText(/after 20 completed games/)).toBeInTheDocument();
  });
  it('supports an unsolved result without conflating it with six guesses', async () => {
    vi.mocked(recordDailyResult).mockResolvedValue({ ...summary, recordedOutcome: 7 });
    render(<DailyComparison puzzleId="today" progress={{ status: 'lost', guesses: ['A','B','C','D','E','F'] }}/>);
    await screen.findByText('9% also went unsolved');
    expect(screen.getByRole('listitem', { name: /Unsolved:.*Your result/ })).toHaveClass('is-you');
  });
  it('handles errors, retries and records successfully without changing the game', async () => {
    vi.mocked(recordDailyResult).mockRejectedValueOnce(new ComparisonError('rate_limited'));
    render(<DailyComparison puzzleId="today" progress={progress}/>);
    await screen.findByText(/Too many requests/);
    fireEvent.click(screen.getByRole('button', { name: 'Retry comparison' }));
    await screen.findByText('Better than');
    expect(progress.guesses).toEqual(['KEN', 'GHA', 'BGD']);
  });
  it('does not claim a ranking if a conflicting first result is already recorded', async () => {
    vi.mocked(recordDailyResult).mockRejectedValue(new ComparisonError('conflict'));
    render(<DailyComparison puzzleId="today" progress={progress}/>);
    await screen.findByText(/different result has already been counted/);
    expect(screen.queryByText('Better than')).not.toBeInTheDocument();
  });
  it('discards a late response from a previous puzzle', async () => {
    let completePrevious!: (s: RecordedSummary) => void;
    vi.mocked(recordDailyResult).mockImplementationOnce(() => new Promise(resolve => { completePrevious = resolve; }));
    const view = render(<DailyComparison puzzleId="yesterday" progress={progress}/>);
    view.rerender(<DailyComparison puzzleId="today" progress={progress}/>);
    await screen.findByText(/100 completed games/);
    await act(async () => { completePrevious({ ...summary, puzzleId: 'yesterday', total: 200, counts: [0, 0, 200, 0, 0, 0, 0] }); });
    expect(screen.queryByText(/200 completed games/)).not.toBeInTheDocument();
  });
  it('keeps uncached submission totals when a cached refresh is older', async () => {
    vi.mocked(getDailySummary).mockResolvedValueOnce({ ...summary, total: 0, counts: [0,0,0,0,0,0,0] });
    render(<DailyComparison puzzleId="today" progress={progress}/>);
    await screen.findByText(/100 completed games/);
    await act(async () => { window.dispatchEvent(new Event('focus')); });
    await waitFor(() => expect(getDailySummary).toHaveBeenCalled());
    expect(screen.getByText(/100 completed games/)).toBeInTheDocument();
  });
});
