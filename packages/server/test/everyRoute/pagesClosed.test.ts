import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { newId, ROUTES } from '@sharetable/shared';
import type { Id, PageRouteName } from '@sharetable/shared';
import { newSite } from './cast.ts';
import type { Reply, Site } from './cast.ts';
import { addDoors, NEVER, roleOnPortal } from './doors.ts';
import type { Doors } from './doors.ts';
import { stored } from './matrix.ts';

/** Every route with a page in its address, with a body that would work. */
const examples = {
  readPage: () => [''], readPageDraft: () => ['/draft'], updatePage: () => ['', { before: null }], duplicatePage: () => ['/copy'], removePage: () => [''],
  planPublishing: () => ['/publish/plan', { ifRevision: '1' }], publishPage: () => ['/publish', { ifRevision: '1' }], unpublishPage: () => ['/publish'], readItem: () => ['/items/0', {}],
  searchPageChoices: (t) => ['/choices', { fieldId: t.nameField }], clickPageButton: (t) => [`/buttons/go/${t.record}`], readPageClick: (t) => [`/clicks/${t.run}`], readPageCode: () => ['/code'],
} satisfies Partial<Record<PageRouteName, (t: Site['t']) => unknown[]>>;
type Name = keyof typeof examples;
const names = Object.keys(examples) as Name[];
const readers: readonly Name[] = ['readPage', 'readItem', 'searchPageChoices', 'clickPageButton', 'readPageClick', 'readPageCode'];
const plain = ({ status, text }: Reply): string => `${status} ${text.replace(/"requestId":"[^"]*"/, '')}`;

it('no route with a page in its address is missing here', () => {
  const all = Object.entries(ROUTES).filter(([name, { path }]) => path.includes('/interfaces/') && path.includes(':pageId') && !name.toLowerCase().includes('form')).map(([name]) => name);
  expect(names.toSorted()).toEqual(all.toSorted());
});

describe.each(['viewer', 'owner'])('somebody who has only an interface, with the role %s on it', (role) => {
  let site: Site;
  let doors: Doors;
  /** Interface and page as in an address, and in which base. */
  let closed: Record<string, [base: string, interfaceId: string, pageId: string]>;
  let unpublished: Record<string, Id<'page'>>;
  beforeAll(async () => {
    site = await newSite();
    doors = await addDoors(site);
    const { t, db } = site;
    roleOnPortal(db, t, role);
    const { page, interfaceIn } = doors;
    // A page of each kind that all of these routes could do something with.
    const full = { type: 'record', description: '', source: doors.list().source, buttons: [{ id: 'go', label: 'Go', automationId: t.automation }] };
    const board = { type: 'dashboard', items: [{ kind: 'number', title: 'How many', width: 3, height: 'low', source: doors.list().source, measure: { how: 'count', fieldId: null } }] };
    const [foreign, elsewhere, gone] = [interfaceIn(t.base, null), interfaceIn(t.otherBase, 'owner'), interfaceIn(t.base, 'owner', true)];
    const extension = { type: 'extension', description: '', extensionId: t.extension, version: 1, sources: [], settings: {} };
    closed = Object.fromEntries([['record', full], ['dashboard', board], ['page with an extension', extension]].flatMap(([kind, config]) => {
      const of = config as object;
      const [far, mine] = [page(foreign, of), page(t.portal, of)];
      return Object.entries({
        'in an interface without a role': [t.base, foreign, far], 'of that interface at the address of the own one': [t.base, t.portal, far], 'of the own one at the address of that interface': [t.base, foreign, mine],
        'of the own one at the address of another base': [t.otherBase, t.portal, mine], 'of an interface in another base, at the address of this one': [t.base, elsewhere, page(elsewhere, of)],
        'in the trash': [t.base, t.portal, page(t.portal, of, { gone: true })], 'of an interface in the trash': [t.base, gone, page(gone, of)],
      }).map(([what, address]) => [`a ${kind} ${what}`, address as [string, string, string]]);
    }));
    unpublished = { 'a record': page(t.portal, null, { draft: full }), 'a dashboard': page(t.portal, null, { draft: board }), 'an extension': page(t.portal, null, { draft: extension }), 'one that cannot be read': page(t.portal, { type: 'list' }) };
  }, 30_000);
  afterAll(() => site.stop());

  const ask = (name: Name, [base, inside, pageId]: [string, string, string]) => {
    const [end, body] = examples[name](site.t) as [string, unknown];
    return site.send('pageOnly', ROUTES[name].method, `/bases/${base}/interfaces/${inside}/pages/${pageId}${end}`, body);
  };
  it.each(names)('%s: every page out of reach answers like one that never was, and nothing changes', async (name) => {
    const { t } = site;
    const before = stored(site);
    // Building is refused at the interface already, for each page alike.
    const missing = plain(await ask(name, [t.base, t.portal, newId('page')]));
    const nowhere = plain(await ask(name, [t.base, newId('interface'), newId('page')]));
    expect(nowhere).toMatch(/^404/);
    for (const [what, address] of Object.entries(closed)) {
      const reply = await ask(name, address);
      expect([missing, nowhere], what).toContain(plain(reply));
      if (address[1] !== t.portal || address[0] !== t.base) expect(reply.status, what).toBe(404);
      expect(reply.text, what).not.toMatch(NEVER);
    }
    expect(stored(site)).toEqual(before);
  });
  it.each(readers)('%s: a page that nobody published, too, also for whoever builds it', async (name) => {
    const missing = plain(await ask(name, [site.t.base, site.t.portal, newId('page')]));
    expect(missing).toMatch(/^404/);
    for (const [what, id] of Object.entries(unpublished)) expect(plain(await ask(name, [site.t.base, site.t.portal, id])), what).toBe(missing);
  });
  it.each(names.filter((name) => name !== 'removePage'))('%s: nothing but what the pages show comes back', async (name) => {
    for (const id of [doors.open, doors.dashboard, ...Object.values(unpublished)]) {
      const reply = await ask(name, [site.t.base, site.t.portal, id]);
      expect(reply.text).not.toMatch(NEVER);
      // This one draws on no table, so there is nothing to hand out.
      if (name === 'publishPage' && id === unpublished['an extension']) { expect(reply.status).toBe(role === 'owner' ? 200 : 403); continue; }
      if (name === 'publishPage' && id !== unpublished['one that cannot be read']) expect(reply.code, reply.text).toBe('notAllowed');
    }
  });
});
