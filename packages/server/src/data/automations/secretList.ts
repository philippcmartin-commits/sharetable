import type { AutomationDraft, Id, SecretSummary, SecretUse } from '@sharetable/shared';
import type { Database } from '../../db/open.ts';
import { prepared } from '../memory/statements.ts';
import { scriptsIn, secretsNamedIn } from './scripts.ts';
import { chosenFor, sharedSecrets } from './secretSharing.ts';
import { storedSecrets } from './secrets.ts';
import type { StoredSecret } from './secrets.ts';
import { personOf } from './stored.ts';

type BaseId = Id<'base'>;
/** Who looks at the secrets of a base, and what they may do there. */
export interface SecretViewer {
  userId: Id<'user'>; writesScripts: boolean; managesAccess: boolean; seesAutomations: boolean;
  /** Whether somebody else has `script.edit` in the base. */ isAuthor(userId: Id<'user'>): boolean;
}

/** `null`: this person must not learn that it is there. */
export function rightsTo(viewer: Pick<SecretViewer, 'userId' | 'writesScripts' | 'managesAccess'>, secret: StoredSecret, isShared: boolean): Pick<SecretSummary, 'mayUse' | 'mayChange'> | null {
  const mayUse = viewer.writesScripts && isShared;
  const mayChange = viewer.writesScripts && secret.createdBy === viewer.userId ? 'all' : viewer.managesAccess ? 'narrow' : null;
  return mayUse || mayChange ? { mayUse, mayChange } : null;
}

/** By name. */
export function summariesOfSecrets(db: Database, baseId: BaseId, viewer: SecretViewer): SecretSummary[] {
  const shared = sharedSecrets(db, baseId, viewer.userId);
  const seen = storedSecrets(db, baseId).flatMap((secret) => { const rights = rightsTo(viewer, secret, shared.has(secret.name)); return rights ? [{ secret, rights }] : []; });
  if (seen.length === 0) return [];
  const users = usersOfSecrets(db, baseId, viewer);
  return seen.map(({ secret: { id, name, createdBy, createdAt, setBy, setAt, sharedWith }, rights }) => {
    const usedBy = users.flatMap((usesOf) => usesOf(name) ?? []);
    return {
      id, name, createdBy: personOf(db, createdBy), createdAt, setBy: personOf(db, setBy), setAt, sharedWith, ...rights,
      chosen: sharedWith === 'chosen' && rights.mayChange ? chosenFor(db, id) : null, uses: usedBy.length, usedBy: viewer.seesAutomations ? usedBy : [],
    };
  });
}

/** Automations of the base that name secrets in the draft or in what runs. Each answers for one name; null: it doesn't have that. `alsoInTrash`: they can come back. */
export function usersOfSecrets(db: Database, baseId: BaseId, { isAuthor }: Pick<SecretViewer, 'isAuthor'>, alsoInTrash = false): ((name: string) => SecretUse | null)[] {
  const mayUse = createAsking(db, baseId, isAuthor);
  return prepared(db, `SELECT a.id, a.name, a.revision, a.draft, a.live_version, v.definition FROM automations a LEFT JOIN automation_versions v ON v.automation_id = a.id AND v.version = a.live_version
    WHERE a.base_id = ? AND (a.deleted_at IS NULL OR ?) AND (instr(a.draft, '"secretNames"') > 0 OR instr(v.definition, '"secretNames"') > 0) ORDER BY a.position, a.id`).all(baseId, alsoInTrash ? 1 : 0).map((row) => {
    const id = row['id'] as Id<'automation'>;
    // A draft can hold anything.
    const scripts = ([[null, row['draft']], [row['live_version'], row['definition']]] as const).filter(([, text]) => text !== null)
      .flatMap(([version, text]) => scriptsIn(JSON.parse(String(text)) as AutomationDraft).map((script) => ({ version, stepId: script.id, names: secretsNamedIn(script) })));
    const allowed = prepared(db, `SELECT u.version, u.step_id, u.allowed_by, s.name FROM secret_uses u JOIN secrets s ON s.id = u.secret_id JOIN automations a ON a.id = u.automation_id
      WHERE u.automation_id = ? AND (u.version IS NULL OR u.version = a.live_version) ORDER BY u.allowed_at DESC`).all(id);
    return (name) => {
      const naming = scripts.filter(({ names }) => names.includes(name));
      if (naming.length === 0) return null;
      const uses = allowed.filter((use) => use['name'] === name);
      const people = uses.map((use) => use['allowed_by'] as Id<'user'> | null);
      const missing = naming.filter(({ version, stepId }) => !uses.some((use) => use['version'] === version && use['step_id'] === stepId));
      // One who may not use it any more is what matters.
      const gone = people.find((one) => one === null || !mayUse(one, name));
      return {
        id, name: String(row['name']), revision: Number(row['revision']), allowedBy: personWithAccount(db, gone === undefined ? people[0] ?? null : gone), isStillShared: gone === undefined,
        allowed: missing.length === 0 ? 'all' : missing.every(({ version }) => version !== null) ? 'draft' : 'none',
      };
    };
  });
}
function personWithAccount(db: Database, id: Id<'user'> | null): SecretUse['allowedBy'] {
  return id !== null && prepared(db, "SELECT 1 FROM users WHERE id = ? AND status <> 'removed'").get(id) ? personOf(db, id) : null;
}
/** Whether somebody may use a secret, asked once per person. */
function createAsking(db: Database, baseId: BaseId, isAuthor: SecretViewer['isAuthor']): (userId: Id<'user'>, name: string) => boolean {
  const known = new Map<Id<'user'>, ReadonlyMap<string, unknown>>();
  return (userId, name) => {
    const names = known.get(userId) ?? (isAuthor(userId) ? sharedSecrets(db, baseId, userId) : new Map());
    known.set(userId, names);
    return names.has(name);
  };
}
