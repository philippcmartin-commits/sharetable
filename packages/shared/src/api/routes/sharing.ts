import { sharePlanSchema, shareSchema } from '../sharing.ts';
import type { Route } from '../routeTypes.ts';

const path = '/api/v1/bases/:baseId/interfaces/:interfaceId/sharing' as const;
const also = 'the same on the interface itself, and nobody gets a right the user does not have';
const manages = { kind: 'permission', permissions: ['access.manage'], scope: 'baseId', also } as const;

/** The window "Share" of an interface (decision 032). Changing and taking a role goes through the routes for access, and withdrawing an invite through those for people. */
export const sharingRoutes = {
  readSharing: { method: 'GET', path, summary: 'Who has an interface and through what, what clients see of each table, and open invites for whoever may invite', guard: { ...manages, grants: true } },
  planSharing: {
    method: 'POST', path: `${path}/plan`, takes: 'large', summary: 'Which tables somebody would see whole, in part or not at all; changes nothing', guard: manages, body: sharePlanSchema,
  },
  previewSharing: {
    method: 'POST', path: `${path}/preview`, takes: 'large', summary: 'See the interface as somebody who gets this, before anybody has it; reading only',
    guard: manages, confirm: true, audit: 'previewSharing', body: sharePlanSchema,
  },
  shareInterface: {
    method: 'POST', path, takes: 'large', summary: 'Give an interface to somebody, with an invite if they have no account', confirm: true, audit: 'shareInterface', body: shareSchema,
    guard: { ...manages, grants: true, also: `${also}; users.manage for an address or a client, and access.manage on the base for limits` },
  },
} satisfies Record<string, Route>;
