CREATE TABLE predictions (
  user_id     uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  match_id    text NOT NULL REFERENCES matches (id),
  round       integer NOT NULL,
  innings     smallint NOT NULL,
  over        smallint NOT NULL,
  bucket      text NOT NULL CHECK (bucket IN ('0-5', '6-10', '11+')),
  -- An over is settled once it ends. If the innings finished before the over
  -- was ever bowled, it is settled with no runs and no points.
  settled     boolean NOT NULL DEFAULT false,
  actual_runs smallint,
  points      smallint,
  created_at  timestamptz NOT NULL DEFAULT now(),

  -- One prediction per fan per over, guaranteed by the database itself.
  PRIMARY KEY (user_id, match_id, round, innings, over)
);

CREATE INDEX predictions_by_over ON predictions (match_id, round, innings, over);
CREATE INDEX predictions_unsettled ON predictions (match_id) WHERE NOT settled;

ALTER TABLE predictions ENABLE ROW LEVEL SECURITY;

-- The computer that fans play against. "!" is not a valid password hash, so
-- nobody can ever log in as it.
INSERT INTO users (id, email, name, password_hash)
VALUES ('00000000-0000-4000-8000-000000000001', 'computer@krikbuzz.invalid', 'The computer', '!');
