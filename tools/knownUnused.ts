/** Unused on purpose. Remove an entry as soon as something uses it: `check-unused.ts` says so. */
export const KNOWN_UNUSED = new Map([
  ['packages/server/src/index.ts|start', 'what the package offers'],
  ['packages/server/src/time/zones.ts|nextMidnight', 'for automations: conditions that change with the day'],
  ['packages/shared/src/model/pages.ts|fieldsInPage', 'for interfaces'],
  ['packages/shared/src/api/routes.ts|RecordRouteName', 'the tests that try every route'],
  ['packages/shared/src/api/routes.ts|NotificationRouteName', 'the tests that try every route'],
  ['packages/shared/src/api/routes.ts|BackupRouteName', 'the tests that try every route'],
  ['packages/shared/src/api/routes.ts|AutomationRouteName', 'the tests that try every route'],
  ['packages/shared/src/api/routes.ts|NetworkRouteName', 'the tests that try every route'],
  ['packages/shared/src/api/routes.ts|OverviewRouteName', 'the tests that try every route'],
  ['packages/shared/src/api/routes.ts|SyncRouteName', 'the tests that try every route'],
  ['packages/shared/src/api/routes.ts|UpdateRouteName', 'the tests that try every route'],
  ['packages/shared/src/api/routes.ts|pathParams', 'the tests that try every route'],
  ['packages/server/src/mcp/toolRoutes.ts|WITHOUT_TOOL', 'reasons for people; a test compares them with the routes'],
  ['packages/server/src/moving/airtable/automations/scripts.ts|MISSING_WHYS', 'texts for people; a test compares them with those of the script runner'],
  ['tools/build/frame.ts|setup', 'Vitest calls it'],
]);
