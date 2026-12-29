import type { z } from 'zod';
import type { Route } from './routeTypes.ts';
import { accountRoutes } from './routes/accounts.ts';
import { accessRoutes } from './routes/access.ts';
import { structureRoutes } from './routes/structure.ts';
import { recordRoutes } from './routes/records.ts';
import { notificationRoutes } from './routes/notifications.ts';
import { automationRoutes } from './routes/automations.ts';
import { pageRoutes } from './routes/pages.ts';
import { sharingRoutes } from './routes/sharing.ts';
import { formRoutes } from './routes/forms.ts';
import { tableLinkRoutes } from './routes/tableLinks.ts';
import { viewLinkRoutes } from './routes/viewLinks.ts';
import { networkRoutes } from './routes/network.ts';
import { ssoRoutes } from './routes/sso.ts';
import { aiRoutes } from './routes/ai.ts';
import { backupRoutes } from './routes/backups.ts';
import { movingRoutes } from './routes/moving.ts';
import { movingInRoutes } from './routes/movingIn.ts';
import { baserowRoutes } from './routes/baserow.ts';
import { airtableRoutes } from './routes/airtable.ts';
import { overviewRoutes } from './routes/overview.ts';
import { syncRoutes } from './routes/syncs.ts';
import { extensionRoutes } from './routes/extensions.ts';
import { updateRoutes } from './routes/updates.ts';

/**
 * The only list of routes. The server registers nothing that is not here. `packages/server/test/everyRoute` asks for each of them
 * as every role, and does not compile while one is missing there.
 */
export const ROUTES = {
  ...accountRoutes, ...ssoRoutes, ...accessRoutes,
  ...structureRoutes, ...recordRoutes, ...notificationRoutes, ...automationRoutes, ...pageRoutes, ...formRoutes, ...networkRoutes, ...aiRoutes, ...backupRoutes, ...movingRoutes, ...movingInRoutes,
  ...baserowRoutes, ...airtableRoutes, ...overviewRoutes, ...extensionRoutes, ...syncRoutes,
  ...updateRoutes, ...sharingRoutes, ...viewLinkRoutes, ...tableLinkRoutes,
};
export type RouteName = keyof typeof ROUTES;
export type AccessRouteName = keyof typeof accessRoutes;
export type AccountRouteName = keyof typeof accountRoutes;
export type StructureRouteName = keyof typeof structureRoutes;
export type RecordRouteName = keyof typeof recordRoutes;
export type NotificationRouteName = keyof typeof notificationRoutes;
export type AutomationRouteName = keyof typeof automationRoutes;
export type PageRouteName = keyof typeof pageRoutes;
export type SharingRouteName = keyof typeof sharingRoutes;
export type FormRouteName = keyof typeof formRoutes;
export type NetworkRouteName = keyof typeof networkRoutes;
export type SsoRouteName = keyof typeof ssoRoutes;
export type AiRouteName = keyof typeof aiRoutes;
export type BackupRouteName = keyof typeof backupRoutes;
export type MovingRouteName = keyof typeof movingRoutes;
export type MovingInRouteName = keyof typeof movingInRoutes;
export type BaserowRouteName = keyof typeof baserowRoutes;
export type AirtableRouteName = keyof typeof airtableRoutes;
export type OverviewRouteName = keyof typeof overviewRoutes;
export type SyncRouteName = keyof typeof syncRoutes;
export type ExtensionRouteName = keyof typeof extensionRoutes;
export type ViewLinkRouteName = keyof typeof viewLinkRoutes;
export type TableLinkRouteName = keyof typeof tableLinkRoutes;
export type UpdateRouteName = keyof typeof updateRoutes;
/** What a handler gets after validation. undefined: the route takes none. */
export type BodyOf<N extends RouteName> = (typeof ROUTES)[N] extends { body: infer S extends z.ZodType } ? z.output<S> : undefined;
/** The same as whoever asks writes it: what has a default may be left out. */
export type BodyInput<N extends RouteName> = (typeof ROUTES)[N] extends { body: infer S extends z.ZodType } ? z.input<S> : undefined;
export type QueryInput<N extends RouteName> = (typeof ROUTES)[N] extends { query: infer S extends z.ZodType } ? z.input<S> : undefined;
export type QueryOf<N extends RouteName> = (typeof ROUTES)[N] extends { query: infer S extends z.ZodType } ? z.output<S> : undefined;
export const routeList: readonly (Route & { name: RouteName })[] =
  Object.entries(ROUTES).map(([name, route]) => ({ ...(route as Route), name: name as RouteName }));

export function pathParams(path: string): string[] {
  return [...path.matchAll(/:([A-Za-z]+)/g)].map((match) => match[1] ?? '');
}
