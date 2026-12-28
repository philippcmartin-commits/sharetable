/** Automations, stored membership, schedules, runs, secrets. */
export const automations = /* sql */ `
CREATE TABLE automations (
  id TEXT PRIMARY KEY, base_id TEXT NOT NULL REFERENCES bases(id), name TEXT NOT NULL, description TEXT NOT NULL DEFAULT '', section TEXT NOT NULL DEFAULT '',
  -- revision counts what people change about the draft, the name and the rest of the settings, so two editors notice each other. Publishing and switching don't count.
  draft TEXT NOT NULL CHECK (json_valid(draft)), revision INTEGER NOT NULL DEFAULT 1, live_version INTEGER,
  -- Events up to this one never start it. Set together with the silent fill of automation_members, whenever the automation is
  -- switched on, resumed or published, or the filter of its view changes.
  active_from_seq INTEGER NOT NULL DEFAULT 0,
  state TEXT NOT NULL CHECK (state IN ('off', 'on', 'pausedLoop')), state_reason TEXT NOT NULL DEFAULT '',
  -- Runs of one automation follow each other unless someone allows more at once.
  parallel_runs INTEGER NOT NULL DEFAULT 1 CHECK (parallel_runs BETWEEN 1 AND 10),
  position REAL NOT NULL, created_at TEXT NOT NULL, deleted_at TEXT, changed_by TEXT REFERENCES users(id)
) STRICT;
CREATE INDEX automations_base ON automations(base_id);
CREATE TABLE automation_versions (
  automation_id TEXT NOT NULL REFERENCES automations(id), version INTEGER NOT NULL, definition TEXT NOT NULL CHECK (json_valid(definition)),
  -- A test saves the draft it runs, so the history can always show what was run.
  kind TEXT NOT NULL CHECK (kind IN ('published', 'test')), created_by TEXT, created_at TEXT NOT NULL, PRIMARY KEY (automation_id, version)
) STRICT, WITHOUT ROWID;

-- Records that match right now. No row means: does not match. Filled silently when switched on or when conditions change.
CREATE TABLE automation_members (
  automation_id TEXT NOT NULL REFERENCES automations(id) ON DELETE CASCADE, record_id TEXT NOT NULL REFERENCES records(id) ON DELETE CASCADE,
  since_seq INTEGER NOT NULL, PRIMARY KEY (automation_id, record_id)
) STRICT, WITHOUT ROWID;
CREATE INDEX automation_members_record ON automation_members(record_id);
-- Tables or fields of this base changed, and its members are not filled in anew yet. Saved with the change, because the server can stop in between.
CREATE TABLE automation_refills (base_id TEXT PRIMARY KEY REFERENCES bases(id) ON DELETE CASCADE) STRICT, WITHOUT ROWID;
-- There is no list of events that still have to be matched: those are the ones with "after" (events_to_empty). It is emptied in the transaction that adds the runs.
CREATE TABLE schedules (
  automation_id TEXT PRIMARY KEY REFERENCES automations(id) ON DELETE CASCADE, next_at TEXT
) STRICT;

-- seq is the order of the queue. Times can be equal, IDs are random.
CREATE TABLE runs (
  seq INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT NOT NULL UNIQUE, automation_id TEXT NOT NULL, version INTEGER NOT NULL,
  -- What started it: an event, a planned time, a timer check or a person. Unique, so nothing can start a run twice.
  start_key TEXT NOT NULL, event_seq INTEGER, record_id TEXT, trigger_data TEXT NOT NULL CHECK (json_valid(trigger_data)),
  cause TEXT NOT NULL CHECK (json_valid(cause)), depth INTEGER NOT NULL DEFAULT 0, rerun_of TEXT REFERENCES runs(id) ON DELETE SET NULL,
  -- Test of a single step: which one, and the run whose results it reads.
  only_step TEXT, earlier_run TEXT REFERENCES runs(id) ON DELETE SET NULL,
  status TEXT NOT NULL CHECK (status IN ('queued', 'running', 'succeeded', 'failed', 'stoppedLoop', 'skippedMissed', 'interrupted')),
  late INTEGER NOT NULL DEFAULT 0, error TEXT, queued_at TEXT NOT NULL, started_at TEXT, finished_at TEXT,
  UNIQUE (automation_id, start_key), FOREIGN KEY (automation_id, version) REFERENCES automation_versions(automation_id, version)
) STRICT;
CREATE INDEX runs_waiting ON runs(automation_id, seq) WHERE status IN ('queued', 'running');
CREATE INDEX runs_history ON runs(automation_id, seq);
CREATE INDEX runs_version ON runs(automation_id, version);
CREATE INDEX runs_failed ON runs(automation_id, seq) WHERE status IN ('failed', 'stoppedLoop', 'interrupted');
-- Without them, removing an old run would look through all others for one that names it.
CREATE INDEX runs_again ON runs(rerun_of) WHERE rerun_of IS NOT NULL;
CREATE INDEX runs_earlier ON runs(earlier_run) WHERE earlier_run IS NOT NULL;
CREATE INDEX runs_record ON runs(automation_id, record_id, queued_at);
-- path is unique within a run, for example "stpA/3/stpB" for the fourth item of a repeating group.
-- A step that writes records saves its row in the same transaction, so a restart continues after the last finished step.
-- A script saves a row with status "running" before it starts. Found after a restart, it means: may be half done, don't repeat.
CREATE TABLE run_steps (
  run_id TEXT NOT NULL REFERENCES runs(id) ON DELETE CASCADE, path TEXT NOT NULL, step_id TEXT NOT NULL, position INTEGER NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('running', 'succeeded', 'failed', 'skipped', 'interrupted')),
  input TEXT, output TEXT, error TEXT, console TEXT, started_at TEXT NOT NULL, finished_at TEXT, CHECK ((status = 'running') = (finished_at IS NULL)),
  PRIMARY KEY (run_id, path)
) STRICT, WITHOUT ROWID;

-- Failed runs for the inbox: one line for each person and automation, counted up until it is read.
CREATE TABLE automation_alerts (
  user_id TEXT NOT NULL REFERENCES users(id), automation_id TEXT NOT NULL REFERENCES automations(id) ON DELETE CASCADE,
  run_id TEXT NOT NULL REFERENCES runs(id) ON DELETE CASCADE, count INTEGER NOT NULL, at TEXT NOT NULL, read_at TEXT, PRIMARY KEY (user_id, automation_id)
) STRICT, WITHOUT ROWID;

CREATE TABLE secrets (
  id TEXT PRIMARY KEY, base_id TEXT NOT NULL REFERENCES bases(id), name TEXT NOT NULL, value_encrypted TEXT NOT NULL,
  created_by TEXT NOT NULL REFERENCES users(id), created_at TEXT NOT NULL, UNIQUE (base_id, name)
) STRICT;
CREATE TABLE fetch_allow_list (base_id TEXT NOT NULL REFERENCES bases(id) ON DELETE CASCADE, host TEXT NOT NULL, port INTEGER NOT NULL, PRIMARY KEY (base_id, host, port)) STRICT, WITHOUT ROWID;
`;
