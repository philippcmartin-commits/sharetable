import { isId } from '@sharetable/shared';
import type { Id } from '@sharetable/shared';
import type { TextLookups } from '../cells/convert.ts';
import type { Gate } from '../gate.ts';
import { nameOf } from '../memory/names.ts';
import type { Stage } from '../memory/stage.ts';
import { prepared } from '../memory/statements.ts';
import type { Sight } from './sight.ts';

/** Whether this person exists as far as whoever asks may know. Missing and hidden answer the same. */
export const isKnownPerson = (stage: Pick<Stage, 'db' | 'schema'>, gate: Gate, id: Id<'user'>): boolean =>
  prepared(stage.db, "SELECT 1 FROM users WHERE id = ? AND status <> 'removed'").get(id) !== undefined && gate.mayName(id, stage.schema.id);

/** Finds people and records by what someone typed. Lists are made on first use and kept for the request, so records carry the names from before it. */
export function textLookups(stage: Stage, gate: Gate, sight: Sight): TextLookups {
  let people: ReturnType<typeof peopleByText> | undefined;
  const names = new Map<Id<'table'>, Map<string, Id<'record'> | null>>();
  return {
    user(text) {
      const wanted = text.trim();
      if (isId('user', wanted)) return isKnownPerson(stage, gate, wanted) ? wanted : null;
      people ??= peopleByText(stage);
      // Someone who can't be named must not even make a name ambiguous.
      const known = (ids: readonly Id<'user'>[] | undefined): Id<'user'>[] => ids?.filter((id) => gate.mayName(id, stage.schema.id)) ?? [];
      // An address belongs to one person, so it goes before a name that looks the same.
      const [found, ...others] = [people.byAddress, people.byName].map((map) => known(map.get(wanted.toLowerCase()))).find((ids) => ids.length > 0) ?? [];
      return found && others.length === 0 ? found : null;
    },
    record(tableId, name) {
      let known = names.get(tableId);
      if (!known) {
        known = new Map();
        // Finding a record by a name the person can't read would tell them the name.
        if (sight.linkNames(tableId)) for (const record of stage.records(tableId)) if (sight.link(record)) addOnce(known, nameOf(stage, record), record.id);
        names.set(tableId, known);
      }
      return known.get(name.trim()) ?? null;
    },
  };
}
function peopleByText(stage: Stage): Record<'byName' | 'byAddress', Map<string, Id<'user'>[]>> {
  const found = { byName: new Map<string, Id<'user'>[]>(), byAddress: new Map<string, Id<'user'>[]>() };
  for (const row of prepared(stage.db, "SELECT id, name, email FROM users WHERE status <> 'removed'").all()) {
    const id = row['id'] as Id<'user'>;
    const name = String(row['name']).toLowerCase();
    found.byName.set(name, [...(found.byName.get(name) ?? []), id]);
    found.byAddress.set(String(row['email']).toLowerCase(), [id]);
  }
  return found;
}
/** null marks a text that several share. */
function addOnce<T>(map: Map<string, T | null>, text: string, id: T): void {
  if (text !== '') map.set(text, map.has(text) ? null : id);
}
