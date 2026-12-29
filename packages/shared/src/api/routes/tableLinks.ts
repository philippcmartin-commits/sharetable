import { createTableLinkSchema, previewTableLinkSchema } from '../tableLinks.ts';
import type { Route } from '../routeTypes.ts';

const all = '/api/v1/bases/:baseId/table-links';
const guard = { kind: 'permission', permissions: ['interface.edit', 'interface.share'], scope: 'baseId' } as const;
const publishing = 'every right on the tables that the link gives out';

/** Sharing tables by link in one step (decision 034). What comes of it is an ordinary interface with an ordinary link. */
export const tableLinkRoutes = {
  listTableLinks: { method: 'GET', path: all, summary: 'Interfaces with links that show tables of this base', guard },
  previewTableLink: { method: 'POST', path: `${all}/preview`, summary: 'What everybody with such a link could read and change; nothing is made', confirm: true, body: previewTableLinkSchema, guard: { ...guard, also: publishing } },
  createTableLink: {
    method: 'POST', path: all, summary: 'Make an interface of tables, publish it and make a link to it, all or nothing', confirm: true, audit: 'createTableLink', body: createTableLinkSchema, guard: { ...guard, also: publishing },
  },
} satisfies Record<string, Route>;
