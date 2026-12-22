CREATE TABLE chat_messages (
  id         integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  match_id   text NOT NULL REFERENCES matches (id),
  user_id    uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  text       text NOT NULL CHECK (length(text) BETWEEN 1 AND 300),
  -- The moment of the match it was sent, shown instead of a clock time.
  innings    smallint NOT NULL,
  overs      text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX chat_messages_latest ON chat_messages (match_id, id DESC);

ALTER TABLE chat_messages ENABLE ROW LEVEL SECURITY;
