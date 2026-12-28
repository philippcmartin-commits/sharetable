import type { SharingRouteName } from '@sharetable/shared';
import type { Things } from './cast.ts';
import { everyRoute, inBase } from './matrix.ts';
import type { Case } from './matrix.ts';

const sharing = (t: Things) => `/bases/${t.base}/interfaces/${t.portal}/sharing`;

/** Somebody who has the interface doesn't manage it, and somebody who manages people has nothing to do with this base. */
const cases: Record<SharingRouteName, Case> = {
  readSharing: { expected: inBase('owner', { reads: true }), request: (t) => [sharing(t)] },
  planSharing: { expected: inBase('owner'), request: (t) => [`${sharing(t)}/plan`, { role: 'viewer', client: { group: { name: 'Clients' }, limits: [{ tableId: t.table, records: 'none' }] } }] },
  previewSharing: { alone: true, expected: inBase('owner'), request: (t) => [`${sharing(t)}/preview`, { role: 'viewer' }] },
  // By address, or with limits, it needs to manage people too: `test/sharing`.
  shareInterface: { alone: true, expected: inBase('owner'), request: (t) => [sharing(t), { to: { userId: t.people.neutral }, role: 'viewer' }] },
};
everyRoute(cases);
