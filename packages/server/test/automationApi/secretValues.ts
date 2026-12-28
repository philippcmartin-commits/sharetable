import { newId } from '@sharetable/shared';
import type { Id } from '@sharetable/shared';
import type { Parts } from '../../src/app/wire.ts';
import { scriptAccess } from '../../src/automation/secrets.ts';

/** What a published script gets that was allowed to use these secrets. The automation is only there while this asks. */
export function secretValues({ store, accounts }: Pick<Parts, 'store' | 'accounts'>, baseId: Id<'base'>, names: readonly string[]): Record<string, string> {
  const { db } = store;
  const [automationId, stepId] = [newId('automation'), newId('step')];
  db.prepare("INSERT INTO automations (id, base_id, name, draft, state, position, created_at) VALUES (?, ?, 'Reads', '{}', 'off', 0, 't')").run(automationId, baseId);
  try {
    db.prepare("INSERT INTO automation_versions (automation_id, version, definition, kind, created_at) VALUES (?, 1, '{}', 'published', 't')").run(automationId);
    db.prepare("INSERT INTO secret_uses (automation_id, version, step_id, secret_id, allowed_at) SELECT ?, 1, ?, id, 't' FROM secrets WHERE base_id = ? AND name IN (SELECT value FROM json_each(?))").run(automationId, stepId, baseId, JSON.stringify(names));
    return scriptAccess({ store, encryptionKey: accounts.encryptionKey, isAuthor: () => false }).readSecrets(baseId, names, { automationId, version: 1, stepId });
  } finally {
    db.prepare('DELETE FROM automation_versions WHERE automation_id = ?').run(automationId);
    db.prepare('DELETE FROM automations WHERE id = ?').run(automationId);
  }
}
