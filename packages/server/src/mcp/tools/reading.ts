import { AppError } from '@sharetable/shared';
import type { ApiRecord, HistoryEntry, QueryAnswer, ReadComment, TableDescription } from '@sharetable/shared';
import type { Ask } from '../ask.ts';
import { ANSWER_MOST, lengthOf, shortTexts, withoutEmpty } from '../saying.ts';
import { tool } from '../tool.ts';
import type { Arguments, Tool } from '../tool.ts';
import { shortCell } from './cells.ts';
import { withOptionIds } from './optionNames.ts';
import { FILTER, RECORD, TABLE, VIEW_ID, at, sent, texts } from './shapes.ts';

const USUAL = 50;
const MOST = 100;

export const READING_TOOLS: readonly Tool[] = [
  tool('query_records', {
    group: 'read', reads: true, needs: ['base_id', 'table_id'], long: true,
    takes: {
      ...TABLE, filter: FILTER, search: { type: 'string', description: 'In the fields of the answer' }, view_id: { ...VIEW_ID, description: 'Take filter, sort and fields of this view. An own filter applies in addition' },
      sort: { type: 'array', items: { type: 'object' }, description: '[{"field":"Due","direction":"asc"}]' }, fields: texts('Names or IDs. Name only those you need'),
      limit: { type: 'integer', maximum: MOST, default: USUAL }, cursor: { type: 'string', description: 'From the last answer, for the next page. Send everything else unchanged' },
    },
    description: 'Finds records of a table. A field that is missing in a record is empty. Long texts are cut; read_record has them whole. "cursor" in the answer: there are more. '
      + 'To count or add up, a view or rollup is better than reading everything.',
    async run(ask, args) {
      const limit = Math.min(Math.max(Number(args['limit'] ?? USUAL), 1), MOST);
      const asked = { ...args, filter: await withOptionIds(ask, args, args['filter']) };
      const first = await page(ask, asked, limit);
      const fits = howManyFit(first.records);
      // Reading fewer again gives a cursor that goes on at the right place.
      const { records, cursor, hasIds } = fits < first.records.length ? await page(ask, asked, fits) : first;
      const note = [
        records.length === 0 ? 'No record fits.' : `${records.length} records${cursor ? ', and there are more: call again with the cursor' : '. That is all'}.`,
        ...(hasIds ? ['Several fields have the same name, so the fields stand under their IDs.'] : []),
      ];
      return { note: note.join(' '), data: withoutEmpty({ cursor, records }) };
    },
  }),
  tool('read_record', {
    group: 'read', reads: true, needs: ['base_id', 'table_id', 'record_id'], long: true, takes: RECORD,
    description: 'One record with all fields in full, and its newest comments.',
    async run(ask, args) {
      const params = at(args);
      const record = await ask('readRecord', { params });
      const names = namesOf(await tableFrom(ask, args));
      const { comments, next } = await ask('listComments', { params }).catch((error: unknown) => {
        // The record could be read a moment ago, so this is about the comments alone: the token was made without them.
        if (error instanceof AppError && error.code === 'notAllowed') return { comments: [], next: false };
        throw error;
      });
      return {
        note: next === false ? 'The token may not read comments.' : next ? 'There are older comments that are not in here.' : '',
        data: withoutEmpty({
          ...recordFrom(record), fields: Object.fromEntries(Object.entries(record.fields).map(([id, cell]) => [names.get(id) ?? id, shortCell(cell)])),
          comments: comments.filter(({ text }) => text !== null).map(commentFrom),
        }),
      };
    },
  }),
  tool('read_record_history', {
    group: 'read', reads: true, needs: ['base_id', 'table_id', 'record_id'], long: true, takes: { ...RECORD, before: { type: 'string', description: 'The "next" of the last answer' } },
    description: 'Who changed what in a record and when, newest first. "via": "ai" is a change by an AI, with the name of the token.',
    async run(ask, args) {
      const { entries, next } = await ask('recordHistory', { params: at(args), query: sent({ before: args['before'] }) });
      const names = namesOf(await tableFrom(ask, args));
      const from = ({ id: _, changes, by, ...entry }: HistoryEntry): object => ({
        ...entry, by: by?.name, changes: Object.entries(changes).map(([id, change]) => ({ field: names.get(id) ?? id, ...Object.fromEntries(Object.entries(change).map(([side, cell]) => [side, shortCell(cell)])) })),
      });
      return { data: withoutEmpty(shortTexts({ next, entries: entries.map(from) })) };
    },
  }),
  tool('read_view', {
    group: 'read', reads: true, needs: ['base_id', 'table_id', 'view_id'], long: true, takes: { ...TABLE, view_id: VIEW_ID },
    description: 'All settings of a view or form, with the revision for update_view and update_form.',
    async run(ask, args) {
      const { id, name, personal, locked, revision, state, config } = viewFrom(await tableFrom(ask, args), args['view_id']);
      const isCut = state === 'partial' ? 'Something in it is about fields that your user can\'t see. It is left out here, and your user can\'t change this view.' : '';
      return { note: isCut, data: { id, name, personal, locked, revision, state, config } };
    },
  }),
];

interface Page { records: object[]; cursor: string | null; hasIds: boolean }
async function page(ask: Ask<'queryRecords'>, args: Arguments, pageSize: number): Promise<Page> {
  const body = sent({ viewId: args['view_id'], filter: args['filter'], search: args['search'], sort: args['sort'], fields: args['fields'], cursor: args['cursor'], pageSize });
  const from = ({ records, cursor }: QueryAnswer, hasIds: boolean): Page => ({
    records: records.map((record) => shortTexts({ ...recordFrom(record), fields: Object.fromEntries(Object.entries(record.fields).map(([name, cell]) => [name, shortCell(cell)])) }) as object), cursor, hasIds,
  });
  try { return from(await ask('queryRecords', { params: at(args), body: { ...body, namesInAnswer: true } }), false); } catch (error) {
    if (!(error instanceof AppError) || error.path?.[0] !== 'namesInAnswer') throw error;
    return from(await ask('queryRecords', { params: at(args), body }), true);
  }
}
/** At least one. A single one that is too long comes in parts. */
function howManyFit(records: readonly object[]): number {
  let length = 0;
  const first = records.findIndex((record) => { length += lengthOf(withoutEmpty(record)) + 1; return length > ANSWER_MOST - 1000; });
  return first === -1 ? records.length : Math.max(first, 1);
}
const recordFrom = ({ id, number, revision, createdAt }: ApiRecord): object => ({ id, number, revision, createdAt });
const commentFrom = ({ id, author, createdAt, text, replyTo, resolved, broughtIn, mentions }: ReadComment): object =>
  ({ id, by: author?.name, at: createdAt, text, replyTo, ...(resolved ? { resolved: true } : {}), ...(broughtIn ? { imported: true } : {}), mentions });
const namesOf = ({ fields }: TableDescription): Map<string, string> => new Map(fields.map(({ id, name }) => [id, name]));

export async function tableFrom(ask: Ask<'readBase'>, args: Arguments): Promise<TableDescription> {
  const { tables } = await ask('readBase', { params: at(args) });
  const table = tables.find(({ id }) => id === args['table_id']);
  if (!table) throw new AppError('notFound', 'This table does not exist', { path: ['table_id'] });
  return table;
}
export function viewFrom({ views }: TableDescription, id: unknown): TableDescription['views'][number] {
  const view = views.find((one) => one.id === id);
  if (!view) throw new AppError('notFound', 'This view does not exist', { path: ['view_id'] });
  return view;
}
