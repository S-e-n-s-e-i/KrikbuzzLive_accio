-- The key pair that proves to browsers' notification services that a message
-- really comes from this site. Made once, by the first server that starts.
CREATE TABLE server_keys (
  name  text PRIMARY KEY,
  value jsonb NOT NULL
);

-- A browser that wants wicket notifications, for one playing of the match only.
CREATE TABLE wicket_alerts (
  endpoint     text PRIMARY KEY,
  match_id     text NOT NULL REFERENCES matches (id),
  round        integer NOT NULL,
  subscription jsonb NOT NULL,
  created_at   timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX wicket_alerts_by_round ON wicket_alerts (match_id, round);

ALTER TABLE server_keys ENABLE ROW LEVEL SECURITY;
ALTER TABLE wicket_alerts ENABLE ROW LEVEL SECURITY;
