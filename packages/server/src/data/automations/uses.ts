import { tCount } from '@sharetable/shared';
import type { AutomationDefinition, Id, Permission, Said, Scope } from '@sharetable/shared';
import type { Database } from '../../db/open.ts';
import { quoted } from '../../language/said.ts';
import { prepared } from '../memory/statements.ts';
import { namesOneOf, scriptsIn } from './scripts.ts';

interface Named { id: Id<'automation'>; name: string }
/**
 * Automations whose published version runs or is paused and names one of these. A definition has them only as IDs, and an ID is long enough
 * to be nothing else, so its text can be searched. That also finds the ones in a script.
 */
export const automationsUsing = (db: Database, baseId: Id<'base'>, ids: readonly string[]): Named[] =>
  prepared(db, `SELECT a.id, a.name FROM automations a JOIN automation_versions v ON v.automation_id = a.id AND v.version = a.live_version
    WHERE a.base_id = ? AND a.state <> 'off' AND a.deleted_at IS NULL AND EXISTS (SELECT 1 FROM json_each(?) WHERE instr(v.definition, value) > 0) ORDER BY a.position, a.id`)
    .all(baseId, JSON.stringify(ids)).map((row) => ({ id: row['id'] as Id<'automation'>, name: String(row['name']) }));
/** The same for names in the code of scripts. The name can stand for something else there, so this is only a guess. */
function automationsNaming(db: Database, baseId: Id<'base'>, names: readonly string[]): Named[] {
  if (names.length === 0) return [];
  return prepared(db, `SELECT a.id, a.name, v.definition FROM automations a JOIN automation_versions v ON v.automation_id = a.id AND v.version = a.live_version
    WHERE a.base_id = ? AND a.state <> 'off' AND a.deleted_at IS NULL AND instr(v.definition, '"runScript"') > 0 ORDER BY a.position, a.id`).all(baseId)
    .filter((row) => scriptsIn(JSON.parse(String(row['definition'])) as AutomationDefinition).some((script) => namesOneOf(script, names))).map((row) => ({ id: row['id'] as Id<'automation'>, name: String(row['name']) }));
}

interface Asking { may(permission: Permission, scope: Scope | null): boolean }
/** The names, for people who may see automations. The others learn that there are some, because it concerns their change too. */
export const namesFor = ({ may }: Asking, baseId: Id<'base'>, automations: readonly { name: string }[]): Said | null =>
  (may('automation.edit', { level: 'base', id: baseId }) ? quoted(automations.map(({ name }) => name)) : null);
/** For a name in quotes in the code of a script. `names`: null for somebody who may not know them. */
export function inScripts(count: number, names: Said | null, change: 'deleted' | 'changed' | 'renamed'): string {
  if (change === 'renamed') {
    return names ? tCount(count, 'The automation {names} may use this: the old name stands in a script. Check the script.', 'The automations {names} may use this: the old name stands in a script. Check the script.', { names })
      : tCount(count, 'An automation may use this: the old name stands in a script. Check the script.', '{count} automations may use this: the old name stands in a script. Check the script.');
  }
  return names ? tCount(count, 'The automation {names} may use this: its name stands in a script. Check the script.', 'The automations {names} may use this: its name stands in a script. Check the script.', { names })
    : tCount(count, 'An automation may use this: its name stands in a script. Check the script.', '{count} automations may use this: its name stands in a script. Check the script.');
}
/** What somebody is about to change or delete. `names`: what scripts may call it. Leave out what is only there together with something else, such as the fields of a table. */
interface Touched { ids: readonly string[]; names: readonly string[] }
/** For the person who is about to do it, with a table or a view. For fields see `../dependencies/warnings.ts`. `renamed`: whoever uses the ID notices nothing. */
export function warningsAbout(db: Database, asking: Asking, baseId: Id<'base'>, { ids, names }: Touched, change: 'deleted' | 'renamed'): string[] {
  const sure = change === 'renamed' ? [] : automationsUsing(db, baseId, ids);
  const maybe = automationsNaming(db, baseId, names).filter(({ id }) => !sure.some((one) => one.id === id));
  const warnings: string[] = [];
  if (sure.length > 0) {
    const names = namesFor(asking, baseId, sure);
    warnings.push(names ? tCount(sure.length, 'The automation {names} uses this. It will fail or no longer start.', 'The automations {names} use this. They will fail or no longer start.', { names })
      : tCount(sure.length, 'An automation uses this. It will fail or no longer start.', '{count} automations use this. They will fail or no longer start.'));
  }
  if (maybe.length > 0) warnings.push(inScripts(maybe.length, namesFor(asking, baseId, maybe), change));
  return warnings;
}
