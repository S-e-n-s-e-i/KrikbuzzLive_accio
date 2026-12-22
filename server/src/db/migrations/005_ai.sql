-- Commentary lines written by the AI, with blanks such as {batter}, reused for
-- every ball of the same kind.
CREATE TABLE commentary_lines (
  situation  text NOT NULL,
  line       text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (situation, line)
);

CREATE TABLE innings_summaries (
  match_id   text NOT NULL REFERENCES matches (id),
  round      integer NOT NULL,
  innings    smallint NOT NULL,
  title      text NOT NULL,
  summary    text NOT NULL,
  highlights jsonb NOT NULL,            -- three short sentences
  written_by text NOT NULL CHECK (written_by IN ('ai', 'scorecard')),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (match_id, round, innings)
);

ALTER TABLE commentary_lines ENABLE ROW LEVEL SECURITY;
ALTER TABLE innings_summaries ENABLE ROW LEVEL SECURITY;
