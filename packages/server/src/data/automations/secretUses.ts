import { AppError, phrase } from '@sharetable/shared';
import type { AutomationDraft, Id, Said } from '@sharetable/shared';
import type { Database } from '../../db/open.ts';
import { prepared } from '../memory/statements.ts';
import { scriptsIn, secretsNamedIn } from './scripts.ts';
import type { DraftScript } from './scripts.ts';
import { secretIds, sharedSecrets } from './secretSharing.ts';
import type { SecretId } from './secretSharing.ts';

type AutomationId = Id<'automation'>;
/** null: the draft. */ type Version = number | null;
/** By step, the names of the secrets it was allowed to use. */
type Uses = ReadonlyMap<string, ReadonlySet<string>>;
interface Allowing { by: Id<'user'> | null; at: string }
/** The person who saves, tests or publishes. */
interface Asking { store: { db: Database }; baseId: Id<'base'>; gate: { userId: Id<'user'> | null }; writesScripts: boolean }

/** Which secrets the person may name in a script, by name. Without `script.edit` none, whatever is shared with them. */
export const usableSecrets = ({ store, baseId, gate, writesScripts }: Asking): Map<string, SecretId> =>
  (writesScripts && gate.userId !== null ? sharedSecrets(store.db, baseId, gate.userId) : new Map<string, SecretId>());

export function usesIn(db: Database, id: AutomationId, version: Version): Uses {
  const uses = new Map<string, Set<string>>();
  for (const row of prepared(db, 'SELECT u.step_id, s.name FROM secret_uses u JOIN secrets s ON s.id = u.secret_id WHERE u.automation_id = ? AND u.version IS ?').all(id, version)) {
    const step = String(row['step_id']);
    uses.set(step, (uses.get(step) ?? new Set()).add(String(row['name'])));
  }
  return uses;
}

/**
 * Whoever changes a script could send away what it gets. So they must be allowed to use every secret that it names, and every one that it has got until now (`before`).
 * A name without a secret is no reason to refuse: the script gets nothing for it, also not when somebody makes one later.
 */
export function needSecrets(asking: Asking, before: Uses, scripts: readonly DraftScript[]): void {
  if (scripts.length === 0) return;
  const [there, usable] = [secretIds(asking.store.db, asking.baseId), usableSecrets(asking)];
  for (const script of scripts) {
    const closed = [...secretsNamedIn(script), ...(before.get(script.id) ?? [])].find((name) => there.has(name) && !usable.has(name));
    if (closed !== undefined) {
      throw new AppError('notAllowed', phrase('This script uses the secret “{closed}”, which is not shared with you. Only somebody who may use it can change or test this script, or publish the change', { closed }),
        { path: ['draft', script.id, 'secretNames'] });
    }
  }
}
const NOTHING: Uses = new Map();
/** For a script that is new to the place it is in. */
export const needNamedSecrets = (asking: Asking, scripts: readonly DraftScript[]): void => { needSecrets(asking, NOTHING, scripts); };

/** After `needSecrets`, in the transaction that saves the draft. Scripts that nobody changed keep what they have, and what is gone from the draft loses it. */
export function allowChanged(asking: Asking, id: AutomationId, draft: AutomationDraft, changed: readonly DraftScript[], at: string): void {
  const { store: { db }, gate } = asking;
  const kept = scriptsIn(draft).filter((script) => !changed.some((one) => one.id === script.id)).map((script) => script.id);
  prepared(db, 'DELETE FROM secret_uses WHERE automation_id = ? AND version IS NULL AND step_id NOT IN (SELECT value FROM json_each(?))').run(id, JSON.stringify(kept));
  if (changed.length === 0) return;
  const usable = usableSecrets(asking);
  for (const script of changed) allow(db, { id, version: null, script }, usable, { by: gate.userId, at });
}
function allow(db: Database, { id, version, script }: { id: AutomationId; version: Version; script: DraftScript }, secrets: ReadonlyMap<string, SecretId>, { by, at }: Allowing): void {
  for (const name of secretsNamedIn(script)) {
    const secretId = secrets.get(name);
    if (!secretId) continue;
    // Nothing in a table differs from nothing, so a unique index doesn't notice a second row for the draft.
    prepared(db, `INSERT INTO secret_uses (automation_id, version, step_id, secret_id, allowed_by, allowed_at) SELECT ?1, ?2, ?3, ?4, ?5, ?6
      WHERE NOT EXISTS (SELECT 1 FROM secret_uses WHERE automation_id = ?1 AND version IS ?2 AND step_id = ?3 AND secret_id = ?4)`).run(id, version, script.id, secretId, by, at);
  }
}
/** Lets the scripts of one automation use one secret. `liveScripts`: only those that are the same in the draft, because that is what the person has seen. */
export function allowOne(db: Database, id: AutomationId, secret: { id: SecretId; name: string }, { draft, version, liveScripts }: { draft: AutomationDraft; version: Version; liveScripts: readonly DraftScript[] }, allowing: Allowing): void {
  const only = new Map([[secret.name, secret.id]]);
  for (const script of scriptsIn(draft)) allow(db, { id, version: null, script }, only, allowing);
  if (version !== null) for (const script of liveScripts) allow(db, { id, version, script }, only, allowing);
}

/** A version gets what the draft has at this moment. */
export function keepUses(db: Database, id: AutomationId, version: number): void {
  prepared(db, `INSERT INTO secret_uses (automation_id, version, step_id, secret_id, allowed_by, allowed_at)
    SELECT automation_id, ?, step_id, secret_id, allowed_by, allowed_at FROM secret_uses WHERE automation_id = ? AND version IS NULL`).run(version, id);
}
/** The draft, what runs and tests that still wait. */
export function stopUses(db: Database, id: AutomationId, secretId: SecretId): void { prepared(db, 'DELETE FROM secret_uses WHERE automation_id = ? AND secret_id = ?').run(id, secretId); }

export interface RunningStep { automationId: AutomationId; version: number; stepId: Id<'step'> }
/** Asked right before a script starts. `tester`: this is the test of a person, so it counts what they may use now. */
export function useOf(db: Database, { automationId, version, stepId }: RunningStep, secretId: SecretId): { tester: Id<'user'> | null; isTest: boolean } | null {
  const row = prepared(db, `SELECT v.kind, v.created_by FROM secret_uses u JOIN automation_versions v ON v.automation_id = u.automation_id AND v.version = u.version
    WHERE u.automation_id = ? AND u.version = ? AND u.step_id = ? AND u.secret_id = ?`).get(automationId, version, stepId, secretId);
  return row ? { tester: row['created_by'] as Id<'user'> | null, isTest: row['kind'] === 'test' } : null;
}

/** Why a script would not get a secret it names. null: it gets it. */
export type SecretSight = (stepId: Id<'step'>, name: string) => Said | null;
/** `usable`: what the person who asks may use. Whether a secret is missing or only not shared with them, they don't learn. */
export function secretSight(db: Database, id: AutomationId, version: Version, usable: ReadonlyMap<string, SecretId>): SecretSight {
  let uses: Uses | undefined;
  return (stepId, name) => {
    uses ??= usesIn(db, id, version);
    if (uses.get(stepId)?.has(name)) return null;
    return usable.has(name) ? phrase('This script may not use the secret “{name}” yet. Look at its code, then allow it', { name }) : phrase('There is no secret “{name}” in this base, or it is not shared with you', { name });
  };
}
/** Scripts of the draft that this person can't change, because they get a secret that isn't shared with them. */
export function lockedScripts(asking: Asking, id: AutomationId, draft: AutomationDraft): Id<'step'>[] {
  const scripts = scriptsIn(draft);
  if (scripts.length === 0) return [];
  const [uses, usable] = [usesIn(asking.store.db, id, null), usableSecrets(asking)];
  return scripts.filter((script) => [...(uses.get(script.id) ?? [])].some((name) => !usable.has(name))).map((script) => script.id);
}
