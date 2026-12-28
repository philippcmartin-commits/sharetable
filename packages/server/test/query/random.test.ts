import { expect, it } from 'vitest';
import type { Id, ReadLink, ReadLookup, StoredRecord } from '@sharetable/shared';
import { updateRecords } from '../../src/data/records/write.ts';
import type { QueryInput } from '../../src/data/query/plan.ts';
import { sortInTurns, Turns } from '../../src/data/query/turns.ts';
import { c, options, p, snapshot, t, tables } from '../records/fixture.ts';
import { look, notSecret, person, world } from './fixture.ts';
import type { World } from './fixture.ts';

type Rec = Id<'record'>;
type Table = Record<Rec, StoredRecord>;
const { projects, tasks, contracts } = tables;
const collator = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });

function dice(seed: number) {
  let state = seed;
  const next = (max: number): number => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return Math.floor((state / 2 ** 32) * max); };
  const pick = <T>(list: readonly T[]): T => list[next(list.length)] as T;
  return { next, pick, some: <T>(list: readonly T[], max: number): T[] => [...new Set(Array.from({ length: next(max + 1) }, () => pick(list)))] };
}

/** The rules once more, written as plainly as possible and without any code of the server: what someone who may not see "secret" gets. */
function slowView(w: World, limited: boolean) {
  const [houses, jobs]: [Table, Table] = [snapshot(w.store.memory, projects), snapshot(w.store.memory, tasks)];
  const name = (record: StoredRecord | undefined): string => String(record?.cells[p.name] ?? record?.cells[t.title] ?? '');
  const visible = (record: StoredRecord | undefined): boolean => record !== undefined && !(limited && name(record).toLowerCase().includes('secret'));
  const links = (table: Table, ids: unknown): Rec[] => ((ids ?? []) as Rec[]).filter((id) => visible(table[id]));
  const rows = Object.values(houses).filter(visible).sort((a, b) => a.number - b.number);
  const titlesOf = (house: StoredRecord) => links(jobs, house.cells[p.tasks]).filter((id) => jobs[id]?.cells[t.title]).map((id) => ({ linkedRecordId: id, value: name(jobs[id]) }));
  const mentionsOf = (house: StoredRecord) => links(jobs, house.cells[p.tasks]).map((id) => ({ linkedRecordId: id, value: links(houses, jobs[id]?.cells[t.mentions]).map((one) => ({ id: one, name: name(houses[one]) })) })).filter((item) => item.value.length > 0);
  const text: Record<string, (house: StoredRecord) => string> = {
    [p.name]: name, [p.budget]: (house) => (house.cells[p.budget] === undefined ? '' : Number(house.cells[p.budget]).toFixed(2)),
    [p.status]: (house) => ({ [options.open]: 'Open', [options.done]: 'Done' })[String(house.cells[p.status])] ?? '',
    [p.tasks]: (house) => links(jobs, house.cells[p.tasks]).map((id) => name(jobs[id])).join(', '),
    [look.taskTitles]: (house) => titlesOf(house).map((item) => item.value).join(', '),
    [look.taskMentions]: (house) => mentionsOf(house).flatMap((item) => item.value.map((one) => one.name)).join(', '),
  };
  return { rows, text, titlesOf, mentionsOf, houses, jobs, links, name };
}

const COLUMNS = [p.name, p.budget, p.status, p.tasks, look.taskTitles, look.taskMentions];
function randomQuery({ next, pick, some }: ReturnType<typeof dice>, jobs: Rec[]) {
  const words = ['a', 'SECRET', 'paint', 'e', '1', 'zz'];
  const sort = some(COLUMNS, 3).map((field) => ({ field, direction: pick(['asc', 'desc'] as const) }));
  const conditions = Array.from({ length: next(4) }, () => {
    const kind = next(5);
    const word = pick(words);
    if (kind === 0) return { field: pick([p.name, p.tasks, look.taskTitles, look.taskMentions]), operator: pick(['contains', 'doesNotContain'] as const), value: word };
    if (kind === 1) return { field: pick([p.name, p.tasks, look.taskTitles, look.taskMentions, p.status]), operator: pick(['isEmpty', 'isNotEmpty'] as const) };
    if (kind === 2) return { field: p.budget, operator: pick(['lt', 'gte'] as const), value: next(6) };
    if (kind === 3) return { field: p.status, operator: pick(['is', 'isNot'] as const), value: options.open };
    return { field: p.tasks, operator: pick(['hasAnyOf', 'hasNoneOf'] as const), value: [pick(jobs)] };
  });
  return { sort, match: pick(['all', 'any'] as const), conditions, search: next(3) === 0 ? pick(words) : undefined };
}
type Query = ReturnType<typeof randomQuery>;

function slowAnswer(view: ReturnType<typeof slowView>, { sort, match, conditions, search }: Query): Rec[] {
  const textOf = (field: string, house: StoredRecord): string => view.text[field]?.(house) ?? '';
  const holds = (house: StoredRecord, { field, operator, value }: Query['conditions'][number]): boolean => {
    const text = textOf(field, house).toLowerCase();
    // A cell with links that have no names is not empty.
    const isEmpty = field === p.tasks ? view.links(view.jobs, house.cells[p.tasks]).length === 0 : field === look.taskMentions ? view.mentionsOf(house).length === 0 : text === '';
    const budget = house.cells[p.budget] as number | undefined;
    const linked = view.links(view.jobs, house.cells[p.tasks]);
    switch (operator) {
      case 'contains': return text.includes(String(value).toLowerCase());
      case 'doesNotContain': return !text.includes(String(value).toLowerCase());
      case 'isEmpty': return isEmpty;
      case 'isNotEmpty': return !isEmpty;
      case 'lt': return budget !== undefined && budget < Number(value);
      case 'gte': return budget !== undefined && budget >= Number(value);
      case 'is': return house.cells[p.status] === value;
      case 'isNot': return house.cells[p.status] !== value;
      case 'hasAnyOf': return linked.includes((value as Rec[])[0] as Rec);
      default: return !linked.includes((value as Rec[])[0] as Rec);
    }
  };
  const key = (field: string, house: StoredRecord): string | number | null =>
    field === p.budget ? (house.cells[p.budget] as number | undefined) ?? null : field === p.status ? [options.open, options.done].indexOf(house.cells[p.status] as never) + 1 || null : textOf(field, house) || null;
  return view.rows
    .filter((house) => conditions.length === 0 || (match === 'all' ? conditions.every((one) => holds(house, one)) : conditions.some((one) => holds(house, one))))
    .filter((house) => search === undefined || COLUMNS.some((field) => textOf(field, house).toLowerCase().includes(search.toLowerCase())))
    .sort((a, b) => {
      for (const { field, direction } of sort) {
        const [x, y] = [key(field, a), key(field, b)];
        const order = x === y ? 0 : x === null ? -1 : y === null ? 1 : typeof x === 'number' ? x - Number(y) : collator.compare(x, String(y));
        if (order !== 0) return direction === 'asc' ? order : -order;
      }
      return a.number - b.number;
    }).map((house) => house.id);
}

it.each([1, 2, 3])('random queries on random data answer like the slow way (seed %i)', async (seed) => {
  const w = world();
  const random = dice(seed);
  const { next, pick, some } = random;
  const word = () => pick(['Paint', 'dig 10', 'Dig 9', 'secret', 'Zebra', 'Émile', undefined, 'a secret door']);
  const jobs = w.create(tasks, ...Array.from({ length: 30 }, () => ({ [t.title]: word() })));
  const houses = w.create(projects, ...Array.from({ length: 40 }, () => ({ [p.name]: word(), [p.budget]: pick([0, 1.5, 5, 9, null]), [p.status]: pick([options.open, options.done, null]) })));
  w.create(contracts, ...houses.slice(0, 20).map((house) => ({ [c.title]: 'C', [c.project]: [house] })));
  updateRecords(w.store, w.all, { tableId: tasks, records: jobs.map((id) => ({ id, fields: { [t.project]: some(houses, 1), [t.mentions]: some(houses, 3) } })) });
  let found = 0;
  for (let round = 0; round < 150; round += 1) {
    const limited = next(3) > 0;
    const who = person(limited ? { rows: notSecret } : {});
    const query = randomQuery(random, jobs);
    const input: Partial<QueryInput> = {
      fields: COLUMNS, pageSize: 1 + next(15), ...(query.sort.length > 0 ? { sort: query.sort } : {}), ...(query.search === undefined ? {} : { search: query.search }),
      ...(query.conditions.length > 0 ? { filter: { match: query.match, items: query.conditions } } : {}),
    };
    const view = slowView(w, limited);
    const answered: Rec[] = [];
    let cursor: string | null = null;
    do {
      const page = await w.query(who, projects, { ...input, ...(cursor === null ? {} : { cursor }) }) as Awaited<ReturnType<World['query']>>;
      for (const record of page.records) {
        const house = view.houses[record.id as Rec] as StoredRecord;
        answered.push(house.id);
        expect((record.fields[p.tasks] as ReadLink[] | null ?? [])).toEqual(view.links(view.jobs, house.cells[p.tasks]).map((id) => ({ id, name: view.name(view.jobs[id]) })));
        expect((record.fields[look.taskTitles] as ReadLookup[] | null ?? [])).toEqual(view.titlesOf(house));
        expect((record.fields[look.taskMentions] as ReadLookup[] | null ?? [])).toEqual(view.mentionsOf(house));
      }
      cursor = page.cursor;
    } while (cursor !== null);
    expect(answered, JSON.stringify(input)).toEqual(slowAnswer(view, query));
    found += answered.length;
  }
  expect(found).toBeGreaterThan(500);
});

it('sorting with breaks gives the same as without, equal entries included', async () => {
  const { next } = dice(5);
  for (const length of [0, 1, 1999, 2000, 2001, 9000]) {
    const items = Array.from({ length }, (_, at) => ({ key: next(50), at }));
    const compare = (a: { key: number }, b: { key: number }): number => a.key - b.key;
    expect(await sortInTurns(items, compare, new Turns())).toEqual([...items].sort(compare));
  }
});
it('long work lets others have a turn', async () => {
  let turns = 0;
  let isOn = true;
  const count = (): void => { turns += 1; if (isOn) setImmediate(count); };
  setImmediate(count);
  const slow = (a: number, b: number): number => { let x = 0; for (let i = 0; i < 2000; i += 1) x += i % 3; return a - b + x * 0; };
  await sortInTurns(Array.from({ length: 8000 }, (_, index) => (index * 7919) % 8000), slow, new Turns());
  isOn = false;
  expect(turns).toBeGreaterThan(3);
});
