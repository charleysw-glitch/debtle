# Daily performance comparisons

The result screen displays seven buckets: solves in 1–6 guesses and unsolved. The player's outcome is highlighted. Comparisons appear after 20 completed games, exclude the player's own recorded finish from the denominator, and show ties separately. Unfinished games and Practice Mode never submit results. The day follows the existing America/New_York puzzle schedule.

## Database setup

1. Add **Neon Postgres** to the existing Debtle project in Vercel's Storage / Marketplace. Connect the Production environment using the default variable names. The integration sets the server-only `DATABASE_URL`. Optional Preview databases must be isolated from production so tests cannot add public results.
2. Set the server-only `RESULTS_HASH_SECRET` in Vercel. Generate a random value with `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`. Keep it stable and do not send it in chat or place it in `VITE_*` variables.
3. Run `migrations/001_daily_results.sql` in the Neon SQL editor, or use `npm run db:setup` with the database's `DATABASE_URL` in the shell environment. The migration is idempotent and does not replace existing data.
4. Deploy after the variables and tables are in place. An unconfigured or unavailable backend returns 503, and the game still works.

Source: https://neon.com/docs/guides/vercel-managed-integration

## API and storage

`POST /api/daily-results` takes `puzzleId`, a random UUID `playerId` persisted in browser storage, and 1–6 unique country guesses. The server derives the answer from the existing daily schedule and computes the outcome itself. It rejects invalid countries, guesses after a win, incomplete games, practice IDs, future IDs and obsolete versions. Today's and yesterday's puzzle are accepted to allow retries across midnight; arbitrary historical backfill is disallowed.

A primary key on `(puzzle_id, participant_key)` makes writes idempotent, including concurrent submissions. The first result is retained. Repeating the same result returns the recorded result; trying to replace it with another outcome returns 409. The POST response includes fresh totals containing that result. GET accepts `?puzzleId=...` and returns only aggregate counts; it uses a 60-second shared cache. The UI ignores cached totals that predate its own successful submission and refreshes once a minute while visible and on returning to the tab. Failed submissions retry once automatically and can be retried manually or when connectivity returns.

Only `puzzle_id`, a per-puzzle HMAC identifier, `outcome`, and `created_at` are stored with each result. Submitted country guesses are validated and then discarded; raw browser IDs, names, emails and IP addresses are not stored with results. A separate, short-lived HMAC of the Vercel-provided IP address limits submissions to 60 per minute per network address. Its keys rotate daily and expired keys are removed on subsequent submissions after 48 hours. Do not log request bodies or connection strings. The functions' hosting platform can maintain its own operational logs.

No player accounts are needed. Clearing browser storage, using another browser or deliberately forging guesses can defeat casual duplicate/cheating controls. The daily schedule is already client-visible; this is a community benchmark, not a verified competitive leaderboard. Origin checks and rate limits reduce accidental duplication and basic spam, but do not prove that a human actually played.

## Validation and operations

```sh
npm ci
npm test
npm run build
```

The server tests execute the migration and SQL against PGlite's embedded Postgres engine, including idempotency, outcome separation, limits and date partitions. UI tests cover ties, small samples, failures, retries, stale cached totals and late responses after a puzzle change. Build type-checks both frontend and API/server files. Vite by itself serves the frontend; use `vercel dev` with server variables to exercise actual API routes locally.

After deployment, fetch `/api/daily-results` to check the current puzzle ID and seven counts. Test writes on an isolated Preview database or as a real completed game, never by seeding synthetic players into production. Confirm that a reload does not increase total results, six-guess wins and losses occupy separate buckets, and no database credentials appear in the browser bundle. Keep `RESULTS_HASH_SECRET` stable across deployments.

Database unavailability must never change a stored game, prevent play, or invent comparison values. Existing personal statistics continue to live in the browser.
