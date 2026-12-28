import type { ExtensionRouteName } from '@sharetable/shared';
import { MARK } from './cast.ts';
import type { Things } from './cast.ts';
import { everyRoute, inBase, inWorkspace } from './matrix.ts';
import type { Case } from './matrix.ts';

const all = (t: Things) => `/workspaces/${t.workspace}/extensions`;
const one = (t: Things) => `${all(t)}/${t.extension}`;
const usable = (t: Things) => `/bases/${t.base}/extensions`;
const places = (t: Things) => `/bases/${t.base}/extension-places`;
const place = (t: Things) => `${places(t)}/${t.extensionPlace}`;
const files = [{ path: 'extension.json', text: JSON.stringify({ name: 'Board' }) }, { path: 'App.tsx', text: 'export default () => null;' }];

/** In the workspace, and only Owners of it have it by themselves. Never a token, whatever its owner may do. */
const writers = inWorkspace();
/** Even reading is for those who write: code tells what somebody plans. */
const readers = inWorkspace({ reads: true });
const cases: Record<ExtensionRouteName, Case> = {
  listExtensions: { expected: readers, request: (t) => [all(t)] },
  createExtension: { expected: writers, request: (t) => [all(t), { name: `${MARK} New` }] },
  addExtensionFile: { expected: writers, request: (t) => [`${all(t)}/file`, { format: 'sharetable-extension', version: 1, name: `${MARK} Sent`, files }] },
  readExtension: { expected: readers, request: (t) => [one(t)] },
  updateExtension: { expected: writers, request: (t) => [one(t), { name: 'Renamed', files, ifRevision: '1' }] },
  previewExtension: { expected: writers, request: (t) => [`${one(t)}/preview`] },
  publishExtension: { expected: writers, request: (t) => [`${one(t)}/publish`, { ifRevision: '1', note: `${MARK} note` }] },
  listExtensionVersions: { expected: readers, request: (t) => [`${one(t)}/versions`] },
  readExtensionVersion: { expected: readers, request: (t) => [`${one(t)}/versions/1`] },
  draftFromVersion: { expected: writers, request: (t) => [`${one(t)}/versions/1/draft`, { ifRevision: '1' }] },
  saveExtensionFile: { expected: readers, request: (t) => [`${one(t)}/file`] },
  removeExtension: { expected: writers, request: (t) => [one(t)] },
  restoreExtension: { expected: writers, request: (t) => [`${all(t)}/${t.goneExtension}/restore`] },

  listUsableExtensions: { expected: inBase('creator', { reads: true }), request: (t) => [usable(t)] },
  readUsableExtension: { expected: inBase('creator', { reads: true }), request: (t) => [`${usable(t)}/${t.extension}`] },
  createExtensionPlace: { expected: inBase('creator'), request: (t) => [places(t), { name: `${MARK} Another`, use: { extensionId: t.extension, version: 1, sources: [], settings: {} } }] },
  readExtensionPlace: { expected: inBase('viewer', { reads: true }), request: (t) => [place(t)] },
  readPlaceCode: { expected: inBase('viewer', { reads: true }), request: (t) => [`${place(t)}/code`] },
  updateExtensionPlace: { expected: inBase('creator'), request: (t) => [place(t), { name: `${MARK} Renamed`, use: { extensionId: t.extension, version: 'newest', sources: [], settings: {} }, before: null, ifRevision: '1' }] },
  removeExtensionPlace: { expected: inBase('creator'), request: (t) => [place(t)] },
};
everyRoute(cases);
