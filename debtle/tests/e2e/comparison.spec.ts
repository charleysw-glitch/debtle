import { test, expect } from '@playwright/test';
import { dailyPuzzle } from '../../src/game/daily';
import data from '../../src/data/debt.json' with { type: 'json' };

const date = '2026-12-10';
const puzzle = dailyPuzzle(date);
const wrong = data.countries.filter(c => c.iso3 !== puzzle.answer).slice(0, 2).map(c => c.iso3);
const summary = { puzzleId: puzzle.id, counts: [5, 10, 25, 25, 15, 10, 10], total: 100, updatedAt: '2026-12-10T17:00:00Z', recordedOutcome: 3 };
test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-10T17:00:00Z'));
});
test('daily finish shows a comparison, survives reload and stays out of Practice', async ({ page }) => {
  const submissions: { playerId: string; puzzleId: string; guesses: string[] }[] = [];
  await page.route('**/api/daily-results*', async route => {
    if (route.request().method() === 'POST') submissions.push(route.request().postDataJSON());
    await route.fulfill({ json: summary });
  });
  await page.addInitScript(({ date, wrong }) => {
    if (!localStorage.getItem('debtle:v1')) localStorage.setItem('debtle:v1', JSON.stringify({ version: 1, daily: { [date]: { guesses: wrong, status: 'playing' } } }));
  }, { date, wrong });
  await page.goto('/');
  await expect(page.getByText('How you compare today')).toHaveCount(0);
  expect(submissions).toHaveLength(0);
  await page.getByRole('combobox').fill(data.countries.find(c => c.iso3 === puzzle.answer)!.name);
  await page.keyboard.press('Enter');
  await page.getByRole('button', { name: 'Guess', exact: true }).click();
  await expect(page.locator('.comparison-headline')).toHaveText('Better than 60%');
  await expect(page.locator('.comparison-muted')).toContainText('24%');
  await expect(page.locator('.comparison-chart .is-you .comparison-label')).toHaveText('3');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(submissions[0]).toMatchObject({ puzzleId: puzzle.id, guesses: [...wrong, puzzle.answer] });
  const firstId = submissions[0].playerId;
  await page.reload();
  await expect(page.locator('.comparison-sample')).toContainText('100 completed games');
  expect(submissions.every(s => s.playerId === firstId)).toBe(true);
  await page.getByRole('button', { name: 'Try practice', exact: true }).click();
  await expect(page.getByText('How you compare today')).toHaveCount(0);
  await expect(page.getByRole('combobox')).toBeVisible();
});
test('database errors leave the completed result usable and allow retry', async ({ page }) => {
  let unavailable = true;
  await page.route('**/api/daily-results*', route => unavailable ? route.fulfill({ status: 503, json: { error: 'comparison_unavailable' } }) : route.fulfill({ json: summary }));
  await page.addInitScript(({ date, guesses }) => localStorage.setItem('debtle:v1', JSON.stringify({ version: 1, daily: { [date]: { guesses, status: 'won' } } })), { date, guesses: [...wrong, puzzle.answer] });
  await page.goto('/');
  await expect(page.getByText(/couldn’t confirm your result/)).toBeVisible();
  await expect(page.locator('.comparison-chart')).toHaveCount(0);
  await expect(page.getByText('You got it in 3 of 6 guesses. Well done!')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Share results', exact: true })).toBeEnabled();
  unavailable = false;
  await page.getByRole('button', { name: 'Retry comparison' }).click();
  await expect(page.locator('.comparison-headline')).toHaveText('Better than 60%');
});

test('reload recovers a saved two-guess result after a rejected submission', async ({ page }) => {
  let rejected = true;
  let firstPlayerId: string | undefined;
  const guesses = [wrong[0], puzzle.answer];
  await page.route('**/api/daily-results*', async route => {
    if (route.request().method() === 'GET') {
      await route.fulfill({ json: { ...summary, total: 1, counts: [0, 0, 1, 0, 0, 0, 0] } });
      return;
    }
    const submission = route.request().postDataJSON();
    expect(submission.guesses).toEqual(guesses);
    firstPlayerId ??= submission.playerId;
    expect(submission.playerId).toBe(firstPlayerId);
    await route.fulfill(rejected
      ? { status: 403, json: { error: 'origin_not_allowed' } }
      : { json: { ...summary, total: 2, counts: [0, 1, 1, 0, 0, 0, 0], recordedOutcome: 2 } });
  });
  await page.addInitScript(({ date, guesses }) => {
    if (!localStorage.getItem('debtle:v1')) localStorage.setItem('debtle:v1', JSON.stringify({ version: 1, daily: { [date]: { guesses, status: 'won' } } }));
  }, { date, guesses });
  await page.goto('/');
  await expect(page.getByText(/couldn’t confirm your result/)).toBeVisible();
  await expect(page.locator('.comparison-chart')).toHaveCount(0);
  rejected = false;
  await page.reload();
  await expect(page.getByText('You got it in 2 of 6 guesses. Well done!')).toBeVisible();
  await expect(page.locator('.comparison-chart .is-you .comparison-label')).toHaveText('2');
  await expect(page.locator('.comparison-chart .is-you .comparison-percent')).toHaveText('50%');
  await expect(page.locator('.comparison-sample')).toContainText('2 completed games');
});
