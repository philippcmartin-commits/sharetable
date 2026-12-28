import { isId, phrase } from '@sharetable/shared';
import type { Id } from '@sharetable/shared';
import { inPassingTransaction } from '../../../db/open.ts';
import type { Database } from '../../../db/open.ts';
import { sideOf } from '../../memory/linkRows.ts';
import type { BaseSchema, LinkField } from '../../memory/schema.ts';
import { prepared } from '../../memory/statements.ts';
import { Breaks, Pace } from '../pace.ts';
import type { ArrivingTable } from './structure.ts';
import { recordFrom } from './records.ts';
import type { Unpacking } from './records.ts';

type RecordId = Id<'record'>;
/** `lost`: those that lead nowhere or don't fit. */
interface LinkCounts { lost: number }
interface ArrivingLinks { old: string; field: LinkField; /** The field on the other side takes one link. */ otherIsSingle: boolean }
/** `from`: the record on the side that owns the rows. `position` and `theirPosition`: the place in the cell on each side. */
interface Wanted { link: ArrivingLinks; mine: RecordId; to: unknown; theirs: RecordId | null; from: string; position: number; theirPosition: number; record: number | string }

/** So many links are put in order before they are saved. IDs are random: one after the other, each would change another part of the file, and that takes four times as long. */
const TOGETHER = 10_000;

/** Second pass: the links of a table, now that all records are there. A link can stand on one side or on both; the order in each cell is that of its own list. */
export async function arriveLinks(around: Unpacking, schema: BaseSchema, table: ArrivingTable, counts: LinkCounts): Promise<void> {
  const { db, source, progress, left } = around;
  const links = [...table.fields].flatMap(([old, { field: { id } }]): ArrivingLinks[] => {
    const field = schema.fields.get(id);
    if (field?.type !== 'link') return [];
    const reverse = field.options.reverseFieldId ? schema.fields.get(field.options.reverseFieldId) : undefined;
    return [{ old, field, otherIsSingle: reverse?.type === 'link' && reverse.options.single }];
  });
  if (links.length === 0) return;
  const [pace, breaks, lasts] = [new Pace(500, 5000, 500), new Breaks(), new Map<string, number>()];
  let wanted: Wanted[] = [];
  let read = 0;
  for await (const lines of source.lines(table.there.id)) {
    for (const line of lines) {
      progress.check();
      await breaks.maybe();
      for (const one of wantedLinks(around, table, line, links, lasts)) wanted.push(one);
    }
    read += lines.length;
    if (wanted.length < TOGETHER) continue;
    await save();
  }
  await save();

  async function save(): Promise<void> {
    wanted.sort((one, other) => (one.from < other.from ? -1 : Number(one.from > other.from)));
    // By links and not by records, because one record can have thousands.
    for (let at = 0; at < wanted.length;) {
      progress.check();
      at += await pace.piece((size) => {
        const some = wanted.slice(at, at + size);
        inPassingTransaction(db, () => {
          for (const one of some) {
            const problem = put(db, one);
            if (problem === null) continue;
            counts.lost += 1;
            left.add({ where: `${table.name} / ${one.link.field.name}`, what: 'link', how: 'missing', why: problem, original: { record: one.record, to: one.to } });
          }
        });
        return some.length;
      });
    }
    progress.add(read);
    [wanted, read] = [[], 0];
  }
}

function wantedLinks({ db, renewal }: Unpacking, table: ArrivingTable, line: string | null, links: readonly ArrivingLinks[], lasts: Map<string, number>): Wanted[] {
  const there = recordFrom(line);
  // The first pass has said what is wrong with it.
  if ('why' in there) return [];
  const mine = renewal.id('record', there.id);
  if (tableOf(db, mine) !== table.id) return [];
  return links.flatMap((link) => {
    const value = Object.hasOwn(there.cells, link.old) ? there.cells[link.old] : null;
    const list = value === null || value === undefined ? [] : Array.isArray(value) ? value as unknown[] : [value];
    const { owner, sql } = sideOf(link.field);
    return [...new Set(list)].map((to, index): Wanted => {
      const found = isId('record', to) ? renewal.id('record', to) : null;
      const theirs = found && tableOf(db, found) === link.field.options.tableId ? found : null;
      const key = `${link.old}${theirs ?? ''}`;
      const last = theirs === null ? 0 : (lasts.get(key) ?? Number(prepared(db, sql.last).get(owner, theirs)?.['position'] ?? 0)) + 1;
      if (theirs !== null) lasts.set(key, last);
      return { link, mine, to, theirs, from: (link.field.options.side === 'from' ? mine : theirs) ?? '', position: index + 1, theirPosition: last, record: there.number ?? there.id };
    });
  });
}
const tableOf = (db: Database, id: RecordId): unknown => prepared(db, 'SELECT table_id FROM records WHERE id = ?').get(id)?.['table_id'];

/** null: the two are linked. A text says why not. */
function put(db: Database, { link: { field, otherIsSingle }, mine, theirs, position, theirPosition }: Wanted): string | null {
  if (!theirs) return phrase('The linked record is not in the parcel, or not in the linked table');
  const { owner, sql } = sideOf(field);
  // It may be there from the other side, mostly in the right place already. Writing it again would double the time.
  const known = prepared(db, sql.position).get(owner, mine, theirs);
  if (known) { if (known['position'] !== position) prepared(db, sql.move).run(position, owner, mine, theirs); return null; }
  if (field.options.single && prepared(db, sql.ofRecord).get(owner, mine)) return phrase('This link field takes one record, and there is one already');
  if (otherIsSingle && (prepared(db, sql.last).get(owner, theirs)?.['position'] ?? null) !== null) return phrase('The linked record takes one link only, and has one already');
  prepared(db, sql.insert).run(owner, mine, theirs, position, theirPosition);
  return null;
}
