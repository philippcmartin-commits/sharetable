import type { Route } from '../routeTypes.ts';

export const overviewRoutes = {
  readOverview: {
    method: 'GET', path: '/api/v1/overview', summary: 'Bases with their tables, records, sizes and what happens in them',
    guard: { kind: 'signedIn', why: 'only bases in which nothing is hidden from the person, and totals of the server for whoever manages the settings' },
  },
} satisfies Record<string, Route>;
