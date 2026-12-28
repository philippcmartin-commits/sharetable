import { createOpening } from '../opening.ts';
import { sharing } from './sharing.ts';
import type { ChangeParts } from './check.ts';
import { customRoleChanges } from './customRoles.ts';
import { accessLists } from './list.ts';
import { roleGrantChanges } from './roleGrants.ts';
import { ruleEditing } from './rules.ts';
import { invitesTo } from './invited.ts';
import { separateGrantChanges } from './separateGrants.ts';

/** The operations behind the routes that give and take rights. Each one checks itself and runs in one transaction. */
export function createAccessChanges(from: Omit<ChangeParts, 'opening'>) {
  const parts = { ...from, opening: createOpening(from) };
  return { ...accessLists(parts), ...roleGrantChanges(parts), ...separateGrantChanges(parts), ...ruleEditing(parts), ...customRoleChanges(parts), ...sharing(parts), ...invitesTo(parts) };
}
export type AccessChanges = ReturnType<typeof createAccessChanges>;
