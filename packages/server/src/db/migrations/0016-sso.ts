/** Signing in with the account of another provider (decision 027). */
export const sso = /* sql */ `
CREATE TABLE sso_providers (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, issuer TEXT NOT NULL UNIQUE, client_id TEXT NOT NULL,
  -- Opens only for this issuer, client and network, so nobody can have it sent elsewhere.
  secret_encrypted TEXT NOT NULL,
  -- A server in the own network that may be reached, exactly under the name and port of the issuer.
  own_network INTEGER NOT NULL CHECK (own_network IN (0, 1)),
  by_address INTEGER NOT NULL CHECK (by_address IN (0, 1)), domains TEXT NOT NULL CHECK (json_valid(domains) AND json_type(domains) = 'array'),
  makes_accounts INTEGER NOT NULL CHECK (makes_accounts IN (0, 1)), confirms_addresses INTEGER NOT NULL CHECK (confirms_addresses IN (0, 1)),
  checks_second_factor INTEGER NOT NULL CHECK (checks_second_factor IN (0, 1)),
  -- Counts every change. Whoever is on the way to the provider meanwhile has to begin again.
  revision INTEGER NOT NULL, created_at TEXT NOT NULL
) STRICT;

-- Whose account it is: the provider and the number it has for the person. Never the address, which is only shown.
-- Those of people who were removed stay, so that they don't get in as somebody new.
CREATE TABLE sso_ties (
  id TEXT PRIMARY KEY, provider_id TEXT NOT NULL REFERENCES sso_providers(id) ON DELETE CASCADE, subject TEXT NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id), email TEXT,
  via TEXT NOT NULL CHECK (via IN ('self', 'invite', 'address')), created_at TEXT NOT NULL, last_used_at TEXT,
  UNIQUE (provider_id, subject)
) STRICT;
CREATE INDEX sso_ties_user ON sso_ties(user_id);

-- Somebody on the way to a provider and back, for 10 minutes. No code, token or secret stands here, only hashes and what was proven.
CREATE TABLE sso_starts (
  state_hash TEXT PRIMARY KEY, browser_hash TEXT NOT NULL UNIQUE, provider_id TEXT NOT NULL REFERENCES sso_providers(id) ON DELETE CASCADE, provider_revision INTEGER NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('signIn', 'invite', 'tie', 'confirm')), user_id TEXT, session_id TEXT, invite_id TEXT, name TEXT,
  started_at TEXT NOT NULL, expires_at TEXT NOT NULL,
  -- Set once, by the first return.
  returned_at TEXT, proven TEXT CHECK (proven IS NULL OR json_valid(proven)), problem TEXT,
  CHECK ((kind IN ('tie', 'confirm')) = (session_id IS NOT NULL)), CHECK ((kind = 'invite') = (invite_id IS NOT NULL))
) STRICT;
CREATE INDEX sso_starts_expires ON sso_starts(expires_at);

-- With which provider somebody came in. Empty: with a password.
ALTER TABLE sessions ADD COLUMN sso_provider_id TEXT;
`;
