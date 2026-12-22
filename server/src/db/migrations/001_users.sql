CREATE TABLE users (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email         text NOT NULL UNIQUE,           -- always stored in lower case
  name          text NOT NULL,
  password_hash text NOT NULL,
  role          text NOT NULL DEFAULT 'fan' CHECK (role IN ('fan', 'admin')),
  created_at    timestamptz NOT NULL DEFAULT now()
);

-- Some hosts (Supabase) also expose tables through a public web API.
-- Row level security with no policies closes that door. Our own server
-- connects as the table's owner, which this does not restrict.
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
