import { AppError, isId } from '@toastable/shared';
import type { IdKind, Scope } from '@toastable/shared';
import type { Ports } from './ports.ts';

/** `grantId`, `ruleId` and so on: the name in the path says which kind of ID it must be. */
const KIND: Record<string, IdKind | readonly IdKind[]> = {
  workspaceId: 'workspace', baseId: 'base', tableId: 'table', fieldId: 'field', viewId: 'view', recordId: 'record', attachmentId: 'attachment', commentId: 'comment',
  exportId: 'export', tokenId: 'token', userId: 'user', groupId: 'group', sessionId: 'session', inviteId: 'invite', roleId: 'role', grantId: 'grant', ruleId: 'rule', interfaceId: 'interface',
  automationId: 'automation', runId: 'run', secretId: 'secret', pageId: 'page', formLinkId: 'formLink', snapshotId: 'snapshot', moveId: 'move', importId: 'import', syncId: 'sync',
  extensionId: 'extension', extensionPlaceId: 'extensionPlace', providerId: 'provider', tieId: 'tie', viewLinkId: 'viewLink', pictureId: 'picture',
  /** A form is a view or a page. */ formId: ['view', 'page'],
};
/** For whoever puts an address together. */
export const kindsOf = (name: string): readonly IdKind[] => [KIND[name] ?? []].flat();
/** Not IDs: a place on a dashboard, what a page calls one of its buttons, a file of an import, and a version of an extension. */
const PLAIN: Record<string, RegExp> = { item: /^\d{1,2}$/, buttonId: /^.{1,40}$/su, fileNumber: /^[1-9]\d{0,5}$/, version: /^[1-9]\d{0,8}$/ };
export const notFound = (): AppError => new AppError('notFound', 'This does not exist, or you have no access to it');

/** A malformed ID answers like one that doesn't exist. A table and an interface in the path must belong to the base in the path, a page to the interface. */
export function checkParams(params: Record<string, string>, ports: Pick<Ports, 'baseOf' | 'baseOfInterface' | 'interfaceOf'>): void {
  for (const [name, value] of Object.entries(params)) {
    if (PLAIN[name]?.test(value)) continue;
    const kind = KIND[name];
    if (!kind && !PLAIN[name]) throw new Error(`The route parameter ${name} has no kind`);
    if (!kind || ![kind].flat().some((one) => isId(one, value))) throw notFound();
  }
  const { tableId, baseId, interfaceId, pageId } = params;
  if (tableId !== undefined && isId('table', tableId) && (baseId === undefined || ports.baseOf(tableId) !== baseId)) throw notFound();
  if (interfaceId !== undefined && isId('interface', interfaceId) && (baseId === undefined || ports.baseOfInterface(interfaceId) !== baseId)) throw notFound();
  if (pageId !== undefined && isId('page', pageId) && (interfaceId === undefined || ports.interfaceOf(pageId) !== interfaceId)) throw notFound();
}

/** The scope a guard speaks about. */
export function scopeOf(place: string, params: Record<string, string>): Scope | null {
  if (place === 'installation') return null;
  const id = params[place];
  const level = place.replace(/Id$/, '');
  if (id === undefined) throw new Error(`The guard needs ${place}, but the path does not have it`);
  return { level, id } as Scope;
}
