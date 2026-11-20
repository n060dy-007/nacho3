-- Waitlist and single-use invite codes. Codes and confirm tokens are stored only as SHA-256 hashes.
-- Unsubscribe tokens are not stored: they are <id>.<hmac(id)>, verified with GATE_SECRET.
CREATE TABLE waitlist (
  id                TEXT PRIMARY KEY,
  email             TEXT NOT NULL,
  email_norm        TEXT NOT NULL UNIQUE,
  status            TEXT NOT NULL CHECK (status IN ('pending', 'confirmed', 'invited', 'redeemed', 'unsubscribed')),
  confirm_hash      TEXT,
  confirm_exp       INTEGER,
  confirm_sent_at   INTEGER,
  consent_ver       TEXT NOT NULL,
  country           TEXT,
  created_at        INTEGER NOT NULL,
  confirmed_at      INTEGER,
  invited_at        INTEGER
);
CREATE INDEX waitlist_status ON waitlist (status, confirmed_at);
CREATE INDEX waitlist_confirm ON waitlist (confirm_hash);

CREATE TABLE invites (
  code_hash     TEXT PRIMARY KEY,
  waitlist_id   TEXT NOT NULL REFERENCES waitlist (id) ON DELETE CASCADE,
  created_at    INTEGER NOT NULL,
  expires_at    INTEGER NOT NULL,
  redeemed_at   INTEGER
);
CREATE INDEX invites_waitlist ON invites (waitlist_id);
