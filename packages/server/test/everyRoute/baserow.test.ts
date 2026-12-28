import type { BaserowRouteName } from '@sharetable/shared';
import { everyRoute, inWorkspace, installation } from './matrix.ts';
import type { Case } from './matrix.ts';

/** Refused before anything is asked, because it is this computer. So nobody outside learns of this test, and whoever gets that far was let in. */
const server = { address: 'http://127.0.0.1:9', login: { kind: 'token', token: 'invented' } };
const cases: Record<BaserowRouteName, Case> = {
  lookAtBaserow: { expected: inWorkspace(), through: 'invalidRequest', request: (t) => [`/workspaces/${t.workspace}/baserow/look`, server] },
  startBaserow: { expected: inWorkspace(), request: (t) => [`/workspaces/${t.workspace}/baserow/start`, { ...server, databaseId: 1 }] },
  listImportAddresses: { expected: installation('settings'), request: () => ['/settings/import-addresses'] },
  setImportAddresses: { expected: installation('settings'), request: () => ['/settings/import-addresses', { addresses: [{ host: 'baserow.example.com', port: 8443 }] }] },
};
everyRoute(cases);
