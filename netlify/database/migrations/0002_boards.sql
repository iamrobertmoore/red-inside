DROP TABLE IF EXISTS healthcheck;

-- One row per team project. Ids are unguessable; the demo board's id is "demo".
CREATE TABLE IF NOT EXISTS boards (
  id text PRIMARY KEY,
  team text NOT NULL,
  project text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- One slice per board per week: the report as written and what was inside it.
CREATE TABLE IF NOT EXISTS slices (
  board_id text NOT NULL REFERENCES boards (id) ON DELETE CASCADE,
  week date NOT NULL,
  report text NOT NULL,
  analysis jsonb NOT NULL,
  redness integer NOT NULL CHECK (redness BETWEEN 0 AND 100),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (board_id, week)
);

-- Every model answer, keyed by a hash of the cleaned report, so the same text is never paid for twice.
-- Unsaved rows are deleted after two days.
CREATE TABLE IF NOT EXISTS analyses (
  key text PRIMARY KEY,
  report text NOT NULL,
  analysis jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Live model calls per day, for the global spending cap.
CREATE TABLE IF NOT EXISTS usage_daily (
  day date PRIMARY KEY,
  live_calls integer NOT NULL DEFAULT 0
);
