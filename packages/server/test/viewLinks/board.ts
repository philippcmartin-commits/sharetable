import type { FilterGroup, Id } from '@toastable/shared';
import { list, source, when } from '../pages/studio.ts';
import { HIDDEN, shop } from './shop.ts';

export type Helpers = Awaited<ReturnType<typeof helpers>>;

/** The shop with a page that people without an account may help on: it shows the open jobs, and what else there is they must not even be able to guess. */
export async function helpers(more: Parameters<typeof shop>[0] = {}) {
  const s = await shop(more);
  s.setting('viewLinksMayChange', true);
  const isOpen = await s.field(s.tasks, 'Open', 'checkbox', {});
  const person = await s.field(s.tasks, 'Person', 'singleUser', { notify: true });
  const site = await s.field(s.tasks, 'Site', 'link', { tableId: s.clients });
  const go = await s.field(s.tasks, 'Go', 'button', { label: 'Go', color: 'blue', automationId: null });
  const harvest = await s.add(s.clients, { [s.client]: 'Harvest', [s.budget]: 5550555 });
  for (const id of [s.roof, s.door]) await s.change(id, { [isOpen]: true, [site]: [s.harbour] });
  /** Clients that the page offers: not the one whose name nobody may learn. */
  const offered = { match: 'all', items: [{ fieldId: s.client, operator: 'doesNotContain', value: HIDDEN }] } as FilterGroup;
  const written = (fieldId: Id<'field'>, more: object = {}) => ({ fieldId, editable: true, ...more });
  const board = (more: object = {}) => list(source(s.tasks, [
    written(s.name), written(s.stage), written(isOpen), written(site, { linkChoices: offered }), written(person), written(s.files), s.hours, s.total, go, { fieldId: s.price, shown: false },
  ], { filter: when(isOpen, 'is', true), sort: [{ fieldId: s.price, direction: 'asc' }], allowCreate: true, allowDelete: true, allowComments: true, ...more }));
  const page = await s.page(board(), 'Board');
  const inTable = (tableId: string) => `${s.inBase}/tables/${tableId}/records`;
  const onPage = { pageId: page as string, tableId: s.tasks as string };
  const versionOf = async (secret: string, recordId: string, more: object = {}): Promise<string> => (await s.record(secret, recordId, { ...onPage, ...Object.fromEntries(Object.entries(more).filter(([name]) => ['pageId', 'tableId', 'item', 'pass'].includes(name))) })).body?.version ?? 'none';
  return {
    ...s, isOpen, assignee: person, site, go, harvest, offered, written, board, boardPage: page, onPage, versionOf,
    linkFor: (rights: object = { mayChange: true, mayDelete: true }, pages: string[] = [page]) => s.linkTo(pages, rights),
    /** With the version of this moment, unless one is given. */
    async write(secret: string, recordId: string, fields: object, more: { version?: string } & Record<string, unknown> = {}) {
      const { version = await versionOf(secret, recordId, more), ...rest } = more;
      return s.post('/view/change', { secret, ...onPage, recordId, version, fields, ...rest });
    },
    create: (secret: string, fields: object, more: object = {}) => s.post('/view/create', { secret, ...onPage, fields, ...more }),
    drop: (secret: string, recordId: string, more: object = {}) => s.post('/view/delete', { secret, ...onPage, recordId, ...more }),
    choices: (secret: string, search: string, more: object = {}) => s.post('/view/choices', { secret, pageId: page, fieldId: site, search, ...more }),
    cells: async (recordId: string, tableId: string = s.tasks) => (await s.must('ada', 'GET', `${inTable(tableId)}/${recordId}`)).fields as Record<string, unknown>,
    history: async (recordId: string, who = 'ada', at = '') => (await s.must(who, 'GET', `${inTable(s.tasks)}/${recordId}/history${at}`)).entries,
    count: () => Number(s.db.prepare('SELECT count(*) AS n FROM records WHERE deleted_at IS NULL').get()?.['n']),
  };
}
