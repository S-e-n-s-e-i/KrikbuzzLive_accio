CREATE TABLE matches (
  id         text PRIMARY KEY,
  title      text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- One row per delivery, and the only record of the match. The scoreboard and
-- scorecard are always worked out from these rows, so they cannot disagree.
CREATE TABLE balls (
  match_id    text NOT NULL REFERENCES matches (id),
  seq         integer NOT NULL CHECK (seq > 0),       -- 1, 2, 3... and never restarts
  round       integer NOT NULL,                       -- which playing of the looping match
  innings     smallint NOT NULL CHECK (innings IN (1, 2)),
  over        smallint NOT NULL CHECK (over >= 0),    -- completed overs, as in "12.3"
  ball        smallint NOT NULL CHECK (ball BETWEEN 1 AND 6),
  batter      text NOT NULL,
  non_striker text NOT NULL,
  bowler      text NOT NULL,
  runs_bat    smallint NOT NULL CHECK (runs_bat BETWEEN 0 AND 6),
  extras      smallint NOT NULL CHECK (extras >= 0),
  extra_type  text CHECK (extra_type IN ('wide', 'no-ball', 'bye', 'leg-bye')),
  wicket      jsonb,                                  -- { kind, player, fielder }
  shot        jsonb,                                  -- { name, angle, distance }
  score       jsonb NOT NULL,                         -- the scoreboard after this ball
  commentary  text,                                   -- filled in later by the AI
  bowled_at   timestamptz NOT NULL DEFAULT now(),

  -- Two rows can never share a seq, even if two servers bowl at the same time.
  PRIMARY KEY (match_id, seq),
  CHECK ((extras > 0) = (extra_type IS NOT NULL))
);

ALTER TABLE matches ENABLE ROW LEVEL SECURITY;
ALTER TABLE balls ENABLE ROW LEVEL SECURITY;
