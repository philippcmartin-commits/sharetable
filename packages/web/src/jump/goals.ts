import { t } from '@toastable/shared';
import type { BaseDescription, Destinations, SessionInfo, WorkspaceSummary } from '@toastable/shared';
import type { IconName } from '../parts/Icon.tsx';
import { basePlace, interfacePlace } from '../state/place.ts';
import type { Place } from '../state/place.ts';
import { baseParts } from '../structure/baseParts.ts';

type BaseEntry = WorkspaceSummary['bases'][number];
export interface Goal {
  /** The ID of the thing, or the name of a page. */ key: string; kind: 'base' | 'table' | 'interface' | 'view' | 'page';
  name: string; /** Where it is, in words. */ where: string; icon: IconName; /** Has a colour of its own. */ base?: BaseEntry; to: Place;
}
interface Known { info: SessionInfo; workspaces: readonly WorkspaceSummary[]; /** null: still on its way. */ destinations: Destinations | null; /** The open one. */ base: BaseDescription | null }

/** Everything one can jump to, in the order of the start page. */
export function goalsOf({ info, workspaces, destinations, base }: Known): Goal[] {
  const inside = new Map(destinations?.bases.map((one) => [one.id, one]));
  const places = workspaces.flatMap((workspace) => workspace.bases.flatMap((one): Goal[] => {
    const { tables = [], interfaces = [] } = inside.get(one.id) ?? {};
    return [
      ...(one.onlyInterfaces ? [] : [{ key: one.id, kind: 'base', name: one.name, where: workspace.name, icon: 'table', base: one, to: basePlace(one.id) } as const]),
      ...tables.map((table): Goal => ({ key: table.id, kind: 'table', name: table.name, where: one.name, icon: 'table', to: basePlace(one.id, { tableId: table.id }) })),
      ...interfaces.map((each): Goal => ({ key: each.id, kind: 'interface', name: each.name, where: one.name, icon: 'screen', to: interfacePlace(one.id, { interfaceId: each.id }) })),
    ];
  }));
  const views = base ? base.tables.flatMap((table) => table.views.map((view): Goal => (
    { key: view.id, kind: 'view', name: view.name, where: table.name, icon: 'grid', to: basePlace(base.id, { tableId: table.id, viewId: view.id }) }))) : [];
  const parts = base ? baseParts(base).map(({ part, icon, label }): Goal => ({ key: part, kind: 'page', name: label, where: base.name, icon, to: basePlace(base.id, { part }) })) : [];
  return [...places, ...views, ...parts, ...pagesFor(info, workspaces)];
}
function pagesFor({ canManageUsers, canManageSettings, installed, viewingAs }: SessionInfo, workspaces: readonly WorkspaceSummary[]): Goal[] {
  const page = (key: string, name: string, icon: IconName, to: Place): Goal => ({ key, kind: 'page', name, where: '', icon, to });
  const hasOverview = !viewingAs && (canManageSettings || workspaces.some(({ bases }) => bases.some(({ manages }) => manages)));
  return [
    page('home', t('All workspaces'), 'home', { page: 'home' }),
    ...(hasOverview ? [page('overview', t('Overview'), 'number', { page: 'overview', workspaceId: null })] : []),
    page('account', t('Your account'), 'person', { page: 'account' }),
    ...(canManageUsers || canManageSettings ? [page('admin', t('Users and settings'), 'gear', { page: 'admin', section: canManageUsers ? 'users' : 'settings' })] : []),
    page('help', t('Help'), 'text', { page: 'help', topic: null }),
    ...(installed ? [page('whatsNew', t('What’s new'), 'history', { page: 'whatsNew' })] : []),
  ];
}
