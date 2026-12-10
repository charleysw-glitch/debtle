CREATE TABLE IF NOT EXISTS debtle_daily_results (
  puzzle_id text NOT NULL CHECK (length(puzzle_id) BETWEEN 12 AND 80),
  participant_key text NOT NULL CHECK (participant_key ~ '^[0-9a-f]{64}$'),
  outcome smallint NOT NULL CHECK (outcome BETWEEN 1 AND 7),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (puzzle_id, participant_key)
);

CREATE TABLE IF NOT EXISTS debtle_submission_limits (
  key text PRIMARY KEY CHECK (key ~ '^[0-9a-f]{64}$'),
  minute_bucket bigint NOT NULL,
  hits integer NOT NULL CHECK (hits BETWEEN 1 AND 60),
  expires_at timestamptz NOT NULL
);

CREATE INDEX IF NOT EXISTS debtle_submission_limits_expiry ON debtle_submission_limits (expires_at);
