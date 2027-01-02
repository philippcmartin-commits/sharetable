import type { StructureRouteName } from '@toastable/shared';
import { gridView, MARK } from './cast.ts';
import { sentPicture } from '../looks/picture.ts';
import { everyRoute, inBase, inTable, inWorkspace, installation, own } from './matrix.ts';
import type { Case } from './matrix.ts';

const field = (name: string) => ({ name, type: 'text', options: {} });
const cases: Record<StructureRouteName, Case> = {
  listWorkspaces: { expected: own({ reads: true, tokens: true }), request: () => ['/workspaces'], forInterfaces: `${MARK} Work` },
  listDestinations: { expected: own({ reads: true }), request: () => ['/destinations'] },
  createWorkspace: { alone: true, expected: installation('users'), request: () => ['/workspaces', { name: 'New' }] },
  updateWorkspace: { expected: inWorkspace(), request: (t) => [`/workspaces/${t.workspace}`, { name: 'New' }] },
  removeWorkspace: { expected: inWorkspace(), request: (t) => [`/workspaces/${t.workspace}`] },
  listTrashedPlaces: { expected: own({ reads: true }), request: () => ['/trash'] },
  restorePlace: { expected: inWorkspace(), request: (t) => ['/trash/restore', { id: t.goneBase }] },
  createBase: { alone: true, expected: inWorkspace(), request: (t) => [`/workspaces/${t.workspace}/bases`, { name: 'New', timeZone: 'UTC' }] },
  readBase: { expected: inBase('viewer', { tokens: 'read', reads: true, but: { tableOnly: 'yes', tableToken: 'yes', besideToken: 'yes' } }), request: (t) => [`/bases/${t.base}`] },
  readOpenApi: { expected: inBase('viewer', { tokens: 'read', reads: true, but: { tableOnly: 'yes', tableToken: 'yes', besideToken: 'yes' } }), request: (t) => [`/bases/${t.base}/openapi.json`] },
  updateBase: { alone: true, expected: inBase('creator'), request: (t) => [`/bases/${t.base}`, { name: 'New' }] },
  uploadPicture: { alone: true, expected: inBase('creator'), request: (t) => [`/bases/${t.base}/pictures?place=${t.base}`, sentPicture()] },
  // It is the banner of the interface too.
  readPicture: { expected: inBase('viewer', { reads: true, but: { tableOnly: 'yes', pageOnly: 'yes' } }), request: (t) => [`/bases/${t.base}/pictures/${t.picture}`] },
  removeBase: { expected: inBase('owner'), request: (t) => [`/bases/${t.base}`] },

  createTable: { expected: inBase('creator', { tokens: 'write' }), request: (t) => [`/bases/${t.base}/tables`, { name: 'New', fields: [field('Name')] }] },
  // The work goes on after the answer. What becomes of it is tested in test/moving/duplicate.
  duplicateTable: { expected: inTable('creator', { but: { tableOnly: 'notAllowed' } }), request: (t) => [`${t.inTable}/duplicate`, { withRecords: false }] },
  updateTable: { alone: true, expected: inTable('creator', { tokens: 'write' }), request: (t) => [t.inTable, { name: 'New' }] },
  removeTable: { expected: inTable('creator'), request: (t) => [t.inTable] },
  createField: { expected: inTable('creator', { tokens: 'write' }), request: (t) => [`${t.inTable}/fields`, field('New')] },
  duplicateField: { expected: inTable('creator', { tokens: 'write' }), request: (t) => [`${t.inTable}/fields/${t.notesField}/duplicate`, {}] },
  updateField: { expected: inTable('creator', { tokens: 'write' }), request: (t) => [`${t.inTable}/fields/${t.nameField}`, { field: field('New') }] },
  removeField: { expected: inTable('creator'), request: (t) => [`${t.inTable}/fields/${t.notesField}`] },
  // Reads, although it is a POST. Nothing of it is saved.
  checkFormula: { alone: true, expected: inTable('viewer', { tokens: 'read', reads: true }), request: (t) => [`${t.inTable}/formula`, { formula: '1 + 1' }] },
  createView: { alone: true, expected: inTable('viewer', { tokens: 'write', but: { archivist: 'notAllowed' } }), request: (t) => [`${t.inTable}/views`, gridView(true)] },
  updateView: { expected: inTable('creator', { tokens: 'write' }), request: (t) => [`${t.inTable}/views/${t.view}`, gridView(false)] },
  removeView: { expected: inTable('creator'), request: (t) => [`${t.inTable}/views/${t.view}`] },
  movePlace: { expected: inTable('creator'), request: (t) => [`/bases/${t.base}/order`, { id: t.view, before: null }] },
  readDependencies: { expected: inTable('viewer', { tokens: 'read', reads: true }), request: (t) => [`/bases/${t.base}/fields/${t.nameField}/dependencies`] },
  readUses: { expected: inTable('creator'), request: (t) => [`/bases/${t.base}/uses?id=${t.table}`] },
  listTrash: { expected: inBase('viewer', { reads: true, but: { tableOnly: 'yes' } }), request: (t) => [`/bases/${t.base}/trash`] },
  restore: { expected: inTable('editor', { tokens: 'write', but: { archivist: 'yes' } }), request: (t) => [`/bases/${t.base}/trash/restore`, { ids: [t.goneRecord] }] },
};
everyRoute(cases);
