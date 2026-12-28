import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ROUTES, routeList } from '@sharetable/shared';
import type { RouteName } from '@sharetable/shared';
import { MARK, newSite } from './cast.ts';
import type { Reply, Site } from './cast.ts';
import { UNSEEN, addDoors, roleOnPortal, through } from './doors.ts';
import type { Doors } from './doors.ts';
import { stored } from './matrix.ts';
import type { Case } from './matrix.ts';
import { recordCases } from './recordCases.ts';

const withDoors = routeList.filter((one) => one.doors).map(({ name }) => name);
const examples: Partial<Record<RouteName, Pick<Case, 'request'>>> = {
  ...recordCases,
  clickButton: { request: (t) => [`${t.inTable}/records/${t.record}/clicks`, { fieldId: t.button }] },
  readRecordNotifications: { request: (t) => [`${t.inTable}/records/${t.record}/notifications`] },
  setRecordNotifications: { request: (t) => [`${t.inTable}/records/${t.record}/notifications`, { following: true, level: 'off' }] },
  readClick: { request: (t) => [`${t.inTable}/records/${t.record}/clicks/${t.run}`] },
};
/** What is left of an answer without the number of the request. */
const plain = ({ status, text }: Reply): string => `${status} ${text.replace(/"requestId":"[^"]*"/, '')}`;

describe.each(['viewer', 'owner'])('somebody who has only an interface, with the role %s on it', (role) => {
  let site: Site;
  let doors: Doors;
  beforeAll(async () => {
    site = await newSite();
    doors = await addDoors(site);
    roleOnPortal(site.db, site.t, role);
  }, 30_000);
  afterAll(() => site.stop());

  it.each(withDoors)('%s: every closed door answers like one that never was, and changes nothing', async (name) => {
    const { t, send, db } = site;
    const example = examples[name];
    if (!example) throw new Error(`${name} needs an example`);
    const [path, body] = await example.request(t, 'pageOnly', send, site) as [string, unknown];
    const before = stored(site);
    const missing = plain(await send('pageOnly', ROUTES[name].method, `${path}?${doors.closed['a page that never was']}`, body));
    expect(missing).toMatch(/^404/);
    for (const [what, door] of Object.entries(doors.closed)) {
      const reply = await through(send, door)('pageOnly', ROUTES[name].method, path, body);
      expect(plain(reply), what).toBe(missing);
      expect(reply.text, what).not.toMatch(new RegExp(`${MARK}|${UNSEEN}`));
    }
    // Through the open page, but at the address of another base.
    const elsewhere = await send('pageOnly', ROUTES[name].method, `${path.replace(t.base, t.otherBase)}?page=${doors.open}`, body);
    expect(plain(elsewhere)).toBe(missing);
    expect(stored(site)).toEqual(before);
    expect(db.prepare("SELECT count(*) AS n FROM runs WHERE status = 'queued'").get()?.['n']).toBe(0);
  });

  it.each(withDoors)('%s: a record, a field or a file that the page does not show answers like one that never was', async (name) => {
    const { t, send } = site;
    const example = examples[name];
    if (!example) throw new Error(`${name} needs an example`);
    const [path, body] = await example.request(t, 'pageOnly', send, site) as [string, unknown];
    const swap = (from: string, to: string) => [path.replaceAll(from, to), JSON.parse(JSON.stringify(body instanceof FormData ? null : body ?? null).replaceAll(from, to))] as const;
    for (const [from, hidden, never] of [[t.record, doors.attic, 'recAAAAAAAAAAAAAA'], [t.nameField, t.notesField, 'fldAAAAAAAAAAAAAA'], [t.filesField, t.notesField, 'fldAAAAAAAAAAAAAA']] as const) {
      const [one, other] = [swap(from, hidden), swap(from, never)];
      if (one[0] === path && (body instanceof FormData || JSON.stringify(one[1]) === JSON.stringify(body ?? null))) continue;
      const ask = async ([to, sent]: readonly [string, unknown]) => through(send, `page=${doors.open}`)('pageOnly', ROUTES[name].method, to, body instanceof FormData ? body : sent ?? undefined);
      const [refused, missing] = [await ask(one), await ask(other)];
      expect(plain(refused).replaceAll(hidden, never)).toBe(plain(missing));
      expect(refused.status, name).not.toBe(200);
    }
  });
});
