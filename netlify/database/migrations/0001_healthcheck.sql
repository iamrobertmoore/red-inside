CREATE TABLE IF NOT EXISTS healthcheck (
  id serial PRIMARY KEY,
  note text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
