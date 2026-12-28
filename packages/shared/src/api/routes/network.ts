import { setNetworkSchema } from '../network.ts';
import type { Route } from '../routeTypes.ts';

const manageSettings = { kind: 'permission', permissions: ['settings.manage'], scope: 'installation' } as const;

export const networkRoutes = {
  readStatus: { method: 'GET', path: '/api/v1/status', summary: 'How this server is doing: version, space on the disk, who is connected', guard: manageSettings },
  readNetwork: { method: 'GET', path: '/api/v1/network', summary: 'Who can reach this server, at which addresses, and the certificate for other devices', guard: manageSettings },
  setNetwork: { method: 'PUT', path: '/api/v1/network', summary: 'Open or close the server for other devices; it happens right after the answer', guard: manageSettings, confirm: true, audit: 'setNetwork', body: setNetworkSchema },
} satisfies Record<string, Route>;
