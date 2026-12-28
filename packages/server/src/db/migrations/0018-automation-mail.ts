/** Emails and messages that automations send (decision 029). */
export const automationMail = /* sql */ `
-- The email of a step, written with its result in one transaction. "mails" has one row for each receiver, so each has its own tries and its own end.
CREATE TABLE step_mails (
  id TEXT PRIMARY KEY, run_id TEXT NOT NULL REFERENCES runs(id) ON DELETE CASCADE, path TEXT NOT NULL,
  automation_id TEXT NOT NULL, base_id TEXT NOT NULL,
  -- Who published the automation, or tested it.
  by_user TEXT,
  -- JSON: to, cc, and where an answer goes. Of a person only the ID.
  receivers TEXT NOT NULL,
  -- JSON: name of the sender, subject and text. Emptied when nobody waits for it any more.
  content TEXT,
  -- A test only keeps it. "toMe": whoever tested it asked for it.
  purpose TEXT NOT NULL CHECK (purpose IN ('send', 'test', 'toMe')), at TEXT NOT NULL
) STRICT;
CREATE INDEX step_mails_run ON step_mails(run_id, path);
CREATE INDEX step_mails_content ON step_mails(at) WHERE content IS NOT NULL;

CREATE TABLE new_mails (
  seq INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT NOT NULL UNIQUE, user_id TEXT REFERENCES users(id),
  link_id TEXT,
  kind TEXT NOT NULL CHECK (kind IN ('test', 'atOnce', 'daily', 'invite', 'newPassword', 'forgotten', 'passwordChanged', 'step')),
  state TEXT NOT NULL CHECK (state IN ('waiting', 'sent', 'failed', 'skipped', 'unknown')), tries INTEGER NOT NULL DEFAULT 0, problem TEXT, code INTEGER,
  created_at TEXT NOT NULL, next_try_at TEXT, ended_at TEXT,
  -- For the kind "step": which email it is, and the place of the receiver in it.
  step_mail_id TEXT REFERENCES step_mails(id) ON DELETE CASCADE, receiver INTEGER,
  -- Set right before the mail server gets the text. Still set after a crash: perhaps it has arrived, so it is never sent again.
  handed_at TEXT,
  CHECK ((state = 'waiting') = (next_try_at IS NOT NULL)), CHECK ((kind IN ('invite', 'step')) = (user_id IS NULL)), CHECK ((kind IN ('invite', 'newPassword')) = (link_id IS NOT NULL)),
  CHECK ((kind = 'step') = (step_mail_id IS NOT NULL)), CHECK ((kind = 'step') = (receiver IS NOT NULL))
) STRICT;
INSERT INTO new_mails (seq, id, user_id, link_id, kind, state, tries, problem, code, created_at, next_try_at, ended_at)
  SELECT seq, id, user_id, link_id, kind, state, tries, problem, code, created_at, next_try_at, ended_at FROM mails;
DROP TABLE mails;
ALTER TABLE new_mails RENAME TO mails;
CREATE INDEX mails_waiting ON mails(next_try_at) WHERE state = 'waiting';
CREATE INDEX mails_link ON mails(link_id, seq) WHERE link_id IS NOT NULL;
CREATE INDEX mails_step ON mails(step_mail_id) WHERE step_mail_id IS NOT NULL;

-- How much automations sent, for the limits. Without references: deleting an automation or a run must not give it back what it has used up.
CREATE TABLE automation_sent (
  seq INTEGER PRIMARY KEY, kind TEXT NOT NULL CHECK (kind IN ('mail', 'notice')), automation_id TEXT NOT NULL, record_id TEXT, count INTEGER NOT NULL, at TEXT NOT NULL,
  -- A stranger set it off, by a form with a link.
  by_stranger INTEGER NOT NULL DEFAULT 0
) STRICT;
CREATE INDEX automation_sent_at ON automation_sent(kind, at);
CREATE INDEX automation_sent_automation ON automation_sent(automation_id, at);

-- What an automation tells people. "parts" is the text in pieces: each piece that comes from a record says from which one, so that everybody only reads what they may see.
CREATE TABLE automation_messages (
  id TEXT PRIMARY KEY, base_id TEXT NOT NULL REFERENCES bases(id) ON DELETE CASCADE, automation_id TEXT NOT NULL, parts TEXT NOT NULL,
  table_id TEXT, record_id TEXT, at TEXT NOT NULL, CHECK ((table_id IS NULL) = (record_id IS NULL))
) STRICT;
CREATE INDEX automation_messages_base ON automation_messages(base_id);
CREATE TABLE automation_message_readers (
  seq INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT NOT NULL UNIQUE, message_id TEXT NOT NULL REFERENCES automation_messages(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id), at TEXT NOT NULL, read_at TEXT, mail_id TEXT, UNIQUE (message_id, user_id)
) STRICT;
CREATE INDEX automation_message_readers_user ON automation_message_readers(user_id, seq);
CREATE INDEX automation_message_readers_mail ON automation_message_readers(mail_id) WHERE mail_id IS NOT NULL;
`;
