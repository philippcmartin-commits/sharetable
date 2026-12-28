import { ROUTES, TOKEN_RIGHT_PERMISSIONS } from '@sharetable/shared';
import type { AiSettings, Permission, Route, RouteName, TokenReach } from '@sharetable/shared';
import type { Tool } from './tool.ts';
import { routesOf } from './tool.ts';

/** Routes that look at more than their guard says. null: nothing for a token with single tables. */
const BEHIND_GUARD: Partial<Record<RouteName, Permission | null>> = { peopleInBase: 'record.read', restore: 'record.delete', listInterfaces: null };

/**
 * The tools an AI is shown: those of groups that are on, and that its token could use somewhere. It only keeps the list short and honest.
 * Called all the same, the route refuses it.
 */
export const isOffered = ({ groups }: Pick<AiSettings, 'groups'>, token: TokenReach, tool: Tool): boolean =>
  groups[tool.group] && ((token.baseIds.length > 0 && (token.canWrite || tool.reads)) || inSomeTable(token, tool));

function inSomeTable({ tables = [] }: TokenReach, tool: Tool): boolean {
  // The first route does what the tool is there for. The others only look something up, or are another way for the same.
  const [main]: readonly RouteName[] = routesOf(tool.name);
  if (main === undefined) return tables.length > 0;
  const { guard }: Route = ROUTES[main];
  const more = BEHIND_GUARD[main];
  if (more === null || (guard.kind === 'permission' && guard.scope !== 'tableId')) return false;
  const needed = [...(guard.kind === 'permission' ? guard.permissions : []), ...(more ? [more] : [])];
  return tables.some(({ rights }) => needed.every((permission) => rights.some((right) => TOKEN_RIGHT_PERMISSIONS[right].includes(permission))));
}
