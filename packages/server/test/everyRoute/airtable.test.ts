import type { AirtableRouteName } from '@sharetable/shared';
import { everyRoute, inWorkspace } from './matrix.ts';
import type { Case } from './matrix.ts';

const about = { token: 'patInvented.0123456789abcdef', baseId: 'appInvented000001', timeZone: 'UTC' };
/** The servers of these tests have no Airtable, so whoever gets through learns that it doesn't answer. */
const cases: Record<AirtableRouteName, Case> = {
  listAirtableBases: { through: 'busy', alone: true, expected: inWorkspace(), request: (t) => [`/workspaces/${t.workspace}/airtable/bases`, { token: about.token }] },
  lookAtAirtable: { through: 'busy', alone: true, expected: inWorkspace(), request: (t) => [`/workspaces/${t.workspace}/airtable/look`, about] },
  importAirtable: { expected: inWorkspace(), request: (t) => [`/workspaces/${t.workspace}/airtable/import`, { ...about, comments: false }] },
};
everyRoute(cases);
