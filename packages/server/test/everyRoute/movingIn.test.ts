import type { MovingInRouteName } from '@sharetable/shared';
import { MARK } from './cast.ts';
import type { Site } from './cast.ts';
import { everyRoute, inBase, inWorkspace, own } from './matrix.ts';
import type { Case, Expected } from './matrix.ts';

/** One for each server, begun by the first admin, with one file in it. */
const imports = new WeakMap<Site, Promise<string>>();
const csv = (): FormData => { const form = new FormData(); form.append('file', new Blob([`Name,${MARK}\nOne,2\n`]), 'list.csv'); return form; };
async function begin({ send, t }: Site): Promise<string> {
  const path = `/workspaces/${t.workspace}/imports/${(await send('boss', 'POST', `/workspaces/${t.workspace}/imports`)).body.id}`;
  if ((await send('boss', 'POST', `${path}/files`, csv())).status !== 200) throw new Error('The file was refused');
  return path;
}
const importIn = (site: Site): Promise<string> => { const known = imports.get(site) ?? begin(site); imports.set(site, known); return known; };
/** A whole base that the first admin had written. */
const zips = new WeakMap<Site, Promise<string>>();
async function pack({ send, t }: Site): Promise<string> {
  const { id } = (await send('boss', 'POST', `/bases/${t.base}/parcel`, {})).body;
  for (;;) {
    const { status } = (await send('boss', 'GET', `/moves/${id}`)).body;
    if (status === 'ready') return `/moves/${id}/parcel`;
    if (!['waiting', 'running'].includes(status)) throw new Error(status);
  }
}
const zipIn = (site: Site): Promise<string> => { const known = zips.get(site) ?? pack(site); zips.set(site, known); return known; };

const making = inWorkspace();
const onlyBoss = Object.fromEntries(Object.entries(own({ reads: true })).map(([actor, answer]) => [actor, answer === 'yes' && actor !== 'boss' ? 'notFound' : answer])) as Expected;
const cases: Record<MovingInRouteName, Case> = {
  beginImport: { expected: making, request: (t) => [`/workspaces/${t.workspace}/imports`] },
  readImport: { expected: inWorkspace({ reads: true }), request: async (_t, _actor, _send, site) => [await importIn(site)] },
  addImportFile: { expected: making, request: async (_t, _actor, _send, site) => [`${await importIn(site)}/files`, csv()] },
  changeImportFile: { expected: making, request: async (_t, _actor, _send, site) => [`${await importIn(site)}/files/1`, { hasHeader: false }] },
  removeImportFile: { expected: making, request: async (_t, _actor, _send, site) => [`${await importIn(site)}/files/1`] },
  startImport: { expected: making, request: async (_t, _actor, _send, site) => [`${await importIn(site)}/start`, {}] },
  cancelImport: { expected: making, request: async (_t, _actor, _send, site) => [await importIn(site)] },
  packBase: { expected: inBase('owner'), request: (t) => [`/bases/${t.base}/parcel`, {}] },
  readPackedBase: { expected: onlyBoss, request: async (_t, _actor, _send, site) => [await zipIn(site)] },
};
everyRoute(cases);
