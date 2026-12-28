import { lookAtBaserowSchema, startBaserowSchema } from '../baserow.ts';
import type { Route } from '../routeTypes.ts';
import { setAllowedAddressesSchema } from '../scripts.ts';

const makesBases = { kind: 'permission', permissions: ['base.manage'], scope: 'workspaceId' } as const;
const settings = { kind: 'permission', permissions: ['settings.manage'], scope: 'installation' } as const;
const addresses = '/api/v1/settings/import-addresses';

/** Making a new base of a database in Baserow, and which servers in the own network may be read for that. */
export const baserowRoutes = {
  lookAtBaserow: { method: 'POST', path: '/api/v1/workspaces/:workspaceId/baserow/look', summary: 'Which databases a Baserow server shows, and what would come along of one. Changes nothing', guard: makesBases, body: lookAtBaserowSchema },
  startBaserow: { method: 'POST', path: '/api/v1/workspaces/:workspaceId/baserow/start', summary: 'Make a new base of one. Answers at once with the work that goes on', guard: makesBases, audit: 'startBaserow', body: startBaserowSchema },
  listImportAddresses: { method: 'GET', path: addresses, summary: 'Servers in the own network that an import may read', guard: settings },
  setImportAddresses: { method: 'PUT', path: addresses, summary: 'Set all of them', guard: settings, confirm: true, audit: 'setImportAddresses', body: setAllowedAddressesSchema },
} satisfies Record<string, Route>;
