import type { Route } from '../routeTypes.ts';
import { installUpdateSchema } from '../updates.ts';

const settings = { kind: 'permission', permissions: ['settings.manage'], scope: 'installation' } as const;

export const updateRoutes = {
  readNews: {
    method: 'GET', path: '/api/v1/whats-new', summary: 'What each version brought, and which one runs',
    guard: { kind: 'signedIn', why: 'only for somebody with a role on a workspace, a base or a table, or who manages users or settings; with interfaces alone it isn\'t there' },
  },
  readUpdates: { method: 'GET', path: '/api/v1/updates', summary: 'Newer versions, as far as they are known. Asks nobody', guard: settings },
  lookForUpdates: { method: 'POST', path: '/api/v1/updates/look', summary: 'Ask the page of the project now whether there is a newer version. Only while the setting for it is on', guard: settings },
  installUpdate: {
    method: 'POST', path: '/api/v1/updates/install', summary: 'Download a newer version, check its signature and put it in place. The server stops for about half a minute; the data is copied first', guard: settings,
    confirm: true, audit: 'installUpdate', body: installUpdateSchema,
  },
} satisfies Record<string, Route>;
