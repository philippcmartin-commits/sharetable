import { changeImportFileSchema, packBaseSchema, startImportSchema } from '../movingIn.ts';
import type { Route } from '../routeTypes.ts';

/** Making a base is what an import does in the end, so nobody else may even bring files. The import itself is known only to the person who began it. */
const makesBases = { kind: 'permission', permissions: ['base.manage'], scope: 'workspaceId', also: 'only imports that the person began; somebody else’s is as unknown as none' } as const;
const all = '/api/v1/workspaces/:workspaceId/imports';
const one = `${all}/:importId` as const;

/** Making a new base of files, and a file of a base. */
export const movingInRoutes = {
  beginImport: { method: 'POST', path: all, summary: 'Begin an import. Files are added one after the other', guard: makesBases },
  readImport: { method: 'GET', path: one, summary: 'What the files hold, and which links between them are possible', guard: makesBases },
  addImportFile: { method: 'POST', path: `${one}/files`, summary: 'Add a CSV file, or a ZIP file with a parcel. Answers what is in it', guard: makesBases, takes: 'file' },
  changeImportFile: { method: 'PATCH', path: `${one}/files/:fileNumber`, summary: 'Read a CSV file again with another encoding, separator or header', guard: makesBases, body: changeImportFileSchema },
  removeImportFile: { method: 'DELETE', path: `${one}/files/:fileNumber`, summary: 'Take a file out again', guard: makesBases },
  startImport: { method: 'POST', path: `${one}/start`, summary: 'Make a new base of the files. Answers at once with the work that goes on', guard: makesBases, takes: 'large', audit: 'startImport', body: startImportSchema },
  cancelImport: { method: 'DELETE', path: one, summary: 'Forget an import that was not started, with its files', guard: makesBases },
  packBase: {
    method: 'POST', path: '/api/v1/bases/:baseId/parcel', summary: 'Write a whole base into a ZIP file that other programs can read. Answers at once with the work that goes on',
    guard: { kind: 'permission', permissions: ['access.manage', 'export'], scope: 'baseId', also: 'sight of every table, field and record' }, confirm: true, audit: 'packBase', body: packBaseSchema,
  },
  readPackedBase: {
    method: 'GET', path: '/api/v1/moves/:moveId/parcel', summary: 'The ZIP file, for as long as exports are kept or until the server stops',
    guard: { kind: 'signedIn', why: 'only for the person who had it written, and only with the same rights as then' }, audit: 'readPackedBase',
  },
} satisfies Record<string, Route>;
