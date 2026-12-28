import { importAirtableSchema, listAirtableBasesSchema, lookAtAirtableSchema } from '../airtable.ts';
import type { Route } from '../routeTypes.ts';

const makesBases = { kind: 'permission', permissions: ['base.manage'], scope: 'workspaceId' } as const;
const all = '/api/v1/workspaces/:workspaceId/airtable';

/** The key to Airtable stands in the body of each of them, because an address ends up in logs. */
export const airtableRoutes = {
  listAirtableBases: { method: 'POST', path: `${all}/bases`, summary: 'The bases that a token of Airtable can read', guard: makesBases, body: listAirtableBasesSchema },
  lookAtAirtable: { method: 'POST', path: `${all}/look`, summary: 'What of a base in Airtable would come along and what would not. Reads no records', guard: makesBases, audit: 'lookAtAirtable', body: lookAtAirtableSchema },
  importAirtable: { method: 'POST', path: `${all}/import`, summary: 'Make a new base of one in Airtable. Answers at once with the work that goes on', guard: makesBases, audit: 'importAirtable', body: importAirtableSchema },
} satisfies Record<string, Route>;
