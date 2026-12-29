import { expect, it } from 'vitest';
import { pathParams, routeList } from '@toastable/shared';
import type { TableLinkRouteName, ViewLinkRouteName } from '@toastable/shared';
import { MARK, newSite } from './cast.ts';
import type { Site, Things } from './cast.ts';
import { everyRoute, inBase, open } from './matrix.ts';
import type { Case } from './matrix.ts';

const links = (t: Things) => `/bases/${t.base}/interfaces/${t.portal}/view-links`;
/** A permission of its own that only Owners have by themselves. */
const sharers = inBase('owner');
const managers = inBase('owner', { reads: true, but: { viewingAs: 'notAllowed' } });
const atStart = (t: Things) => ({ pages: [{ pageId: t.pages.start }] });
const byLink = (request: Case['request']): Case => ({ expected: open(), alone: true, request });
const onFiles = (t: Things) => ({ secret: t.viewSecret, pageId: t.pages.files, tableId: t.table });

const onChanged = (t: Things) => ({ secret: t.changeSecret, pageId: t.pages.changed, tableId: t.table });

const tableLinks = (t: Things) => `/bases/${t.base}/table-links`;
const shares = (t: Things) => ({ name: `${MARK} Shared`, tables: [{ tableId: t.table, fieldIds: [t.nameField] }], mayChange: true });

// The interface alone gives no right to look at its links: whoever has only that gets "not allowed" instead of "not found".
const sees = <T extends Case['expected']>(expected: T): T => ({ ...expected, pageOnly: 'notAllowed' });
const cases: Record<ViewLinkRouteName | TableLinkRouteName, Case> = {
  listViewLinks: { expected: sees(managers), request: (t) => [links(t)] },
  previewViewLink: { expected: sees(sharers), request: (t) => [`${links(t)}/preview`, atStart(t)] },
  createViewLink: {
    expected: sees(sharers), request: async (t, _actor, send) => {
      const { versions = [{ version: 'none' }] } = (await send('boss', 'POST', `${links(t)}/preview`, atStart(t))).body;
      return [links(t), { name: `${MARK} New`, expiresAt: null, pages: [{ ...atStart(t).pages[0], version: versions[0].version }] }];
    },
  },
  updateViewLink: { expected: sees(sharers), request: (t) => [`${links(t)}/${t.viewLink}`, { isOn: false }] },
  removeViewLink: { expected: sees(sharers), request: (t) => [`${links(t)}/${t.viewLink}`] },
  openView: byLink((t) => ['/view/open', { secret: t.viewSecret }]),
  viewPage: byLink((t) => ['/view/page', { secret: t.viewSecret, pageId: t.pages.start }]),
  viewRecords: byLink((t) => ['/view/records', { ...onFiles(t), pageId: t.pages.actions, asked: {} }]),
  viewRecord: byLink((t) => ['/view/record', { ...onFiles(t), pageId: t.pages.actions, recordId: t.record }]),
  viewItem: byLink((t) => ['/view/item', { secret: t.viewSecret, pageId: t.pages.numbers, item: 0, asked: {} }]),
  viewCode: byLink((t) => ['/view/code', { secret: t.viewSecret, pageId: t.pages.board }]),
  viewPicture: byLink(async (t, _actor, send) => [String((await send('stranger', 'POST', '/view/open', { secret: t.viewSecret })).body.look.banner).replace('/api/v1', '')]),
  listTableLinks: { expected: sharers, request: (t) => [tableLinks(t)] },
  previewTableLink: { expected: sharers, request: (t) => [`${tableLinks(t)}/preview`, shares(t)] },
  createTableLink: {
    expected: sharers, request: async (t, _actor, send) => {
      const { version = 'none' } = (await send('boss', 'POST', `${tableLinks(t)}/preview`, shares(t))).body;
      return [tableLinks(t), { ...shares(t), version, expiresAt: null, despiteRules: true }];
    },
  },
  viewChange: byLink(async (t, _actor, send) => {
    const { version } = (await send('stranger', 'POST', '/view/record', { ...onChanged(t), recordId: t.record })).body;
    return ['/view/change', { ...onChanged(t), recordId: t.record, version, fields: { [t.linkField]: [] } }];
  }),
  viewCreate: byLink((t) => ['/view/create', { ...onChanged(t), fields: {} }]),
  viewDelete: { expected: open(), request: (t) => ['/view/delete', { ...onChanged(t), recordId: t.record }] },
  viewChoices: byLink((t) => ['/view/choices', { secret: t.changeSecret, pageId: t.pages.changed, fieldId: t.linkField, search: 'open' }]),
  viewFile: byLink(async (t, _actor, send) => [String((await send('stranger', 'POST', '/view/record', { ...onFiles(t), recordId: t.record })).body.fields[t.filesField][0].url).replace('/api/v1', '')]),
};
everyRoute(cases);

it('the secret of a link opens no other route, in whatever place somebody sends it', async () => {
  // Strangers may ask only so often in a minute.
  let now = Date.now();
  const { t, as, db, stop }: Site = await newSite({ clock: () => (now += 2000) });
  const own = new Set<string>(Object.keys(cases));
  const ids: Record<string, string> = {
    workspaceId: t.workspace, baseId: t.base, tableId: t.table, recordId: t.record, fieldId: t.filesField, attachmentId: t.attachment, viewId: t.view, commentId: t.comment, interfaceId: t.portal,
    pageId: t.pages.files, viewLinkId: t.viewLink, formId: t.form, automationId: t.automation, runId: t.run,
  };
  const { url } = as('stranger');
  const secret = t.viewSecret;
  const places: { headers?: Record<string, string>; query?: string }[] = [
    { headers: { authorization: `Bearer ${secret}` } }, { headers: { 'x-form-secret': secret, 'x-view-secret': secret } }, { headers: { cookie: `toastable=${secret}; __Host-toastable=${secret}`, 'x-csrf-token': secret } },
    { query: `?page=${t.pages.files}` }, { query: `?secret=${secret}` },
  ];
  const changes = () => Number(db.prepare('SELECT total_changes() AS n').get()?.['n']);
  const others = routeList.filter(({ name, guard }) => !own.has(name) && guard.kind !== 'public');
  expect(others.length).toBeGreaterThan(150);
  const before = changes();
  for (const { name, method, path } of others) {
    const address = `${url}${pathParams(path).reduce<string>((made, param) => made.replace(`:${param}`, ids[param] ?? 'x'), path)}`;
    for (const { headers = {}, query = '' } of places) {
      const answer = await fetch(`${address}${query}`, { method, headers: { origin: url, 'content-type': 'application/json', ...headers }, ...(method === 'GET' ? {} : { body: JSON.stringify({ secret, pageId: t.pages.files }) }) });
      const text = await answer.text();
      expect([name, answer.status, JSON.parse(text).error.code]).toEqual([name, 401, 'notSignedIn']);
      expect(text).not.toContain(MARK);
    }
  }
  expect(changes()).toBe(before);
  await stop();
}, 60_000);

it('what is public for others takes no secret of a link to look at', async () => {
  const { t, send, stop } = await newSite();
  const secret = t.viewSecret;
  expect((await send('stranger', 'POST', '/forms/open', { secret })).code).toBe('notFound');
  expect((await send('stranger', 'POST', '/view/open', { secret: t.formSecret })).code).toBe('notFound');
  await stop();
});
