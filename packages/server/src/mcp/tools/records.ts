import type { ApiRecord } from '@sharetable/shared';
import { tool } from '../tool.ts';
import type { Arguments, Tool } from '../tool.ts';
import { CELLS, ONCE, RECORD, TABLE, at, sent, texts } from './shapes.ts';

/** Not the records themselves: somebody can switch off reading and leave writing on. */
const idsOf = (records: readonly Pick<ApiRecord, 'id'>[]): string[] => records.map(({ id }) => id);
const written = (args: Arguments): Record<string, unknown> => ({ records: args['records'], convertText: args['convert_text'] ?? true });
const CONVERT = { convert_text: { type: 'boolean', default: true, description: 'Reads texts as options, dates, numbers and names of people, and creates missing options if your user may' } } as const;
const listOf = (properties: Record<string, object>, required: string[]): { type: 'array'; items: { type: 'object'; properties: Record<string, object>; required: string[] } } =>
  ({ type: 'array', items: { type: 'object', properties, required } });

export const RECORD_TOOLS: readonly Tool[] = [
  tool('create_records', {
    group: 'records', needs: ['base_id', 'table_id', 'records'],
    takes: {
      ...TABLE, records: { ...listOf({ fields: CELLS }, ['fields']), description: 'Up to 50. All are saved or none' },
      match_by: texts('Up to 5 fields. A record with the same values in them is changed instead of creating another one'), ...CONVERT, once: ONCE,
    },
    description: 'Creates records and gives their IDs in the same order. Example for records: [{"fields":{"Name":"Harbour film","Status":"Open","Due":"2026-03-31"}}].',
    async run(ask, args) {
      const request = { params: at(args), once: args['once'] };
      if (args['match_by'] === undefined) {
        const { records, added = records } = await ask('createRecords', { ...request, body: written(args) });
        return { data: { ids: idsOf(added) } };
      }
      const { records, created = [] } = await ask('upsertRecords', { ...request, body: { ...written(args), matchBy: args['match_by'] } });
      return { note: `${created.length} created, ${records.length - created.length} changed.`, data: { ids: idsOf(records), created } };
    },
  }),
  tool('update_records', {
    group: 'records', destroys: true, needs: ['base_id', 'table_id', 'records'],
    takes: {
      ...TABLE, ...CONVERT,
      records: {
        ...listOf({ id: { type: 'string' }, fields: CELLS, ifRevision: { type: 'integer', description: 'From your last reading. If one of these fields was changed since, nothing is saved' } }, ['id', 'fields']),
        description: 'Up to 50. All are saved or none',
      },
    },
    description: 'Changes only the fields that you name. null empties a field. A list, such as the options or links of a record, is replaced as a whole.',
    async run(ask, args) { return { data: { ids: idsOf((await ask('updateRecords', { params: at(args), body: written(args) })).records) } }; },
  }),
  tool('delete_records', {
    group: 'records', destroys: true, needs: ['base_id', 'table_id', 'record_ids'], takes: { ...TABLE, record_ids: texts('Up to 50') },
    description: 'Moves records to the trash. Ask your user before, unless they told you to delete exactly these. restore_records brings them back for a limited time.',
    async run(ask, args) { return { note: 'They are in the trash now.', data: await ask('deleteRecords', { params: at(args), body: { ids: args['record_ids'] } }) }; },
  }),
  tool('restore_records', {
    group: 'records', needs: ['base_id', 'record_ids'], takes: { base_id: TABLE.base_id, record_ids: texts('Up to 50 of one table') },
    description: 'Brings deleted records back from the trash.',
    async run(ask, args) {
      const { emptiedLinks } = await ask('restore', { params: at(args), body: { ids: args['record_ids'] } });
      return { note: 'They are back.', ...(emptiedLinks.length > 0 ? { data: { linksThatWereTakenInTheMeantime: emptiedLinks } } : {}) };
    },
  }),
  tool('add_comment', {
    group: 'records', needs: ['base_id', 'table_id', 'record_id', 'text'],
    takes: { ...RECORD, text: { type: 'string', description: '@[usr…] mentions somebody and tells them' }, reply_to: { type: 'string', description: 'com… of the first comment of a thread' }, once: ONCE },
    description: 'Writes a comment on a record. It stands there under the name of your user, so write nothing they would not want to say.',
    async run(ask, args) {
      const { id, notTold } = await ask('createComment', { params: at(args), once: args['once'], body: sent({ text: args['text'], replyTo: args['reply_to'] }) });
      return { data: { id, ...(notTold.length > 0 ? { notToldBecauseTheyCanNotSeeTheRecord: notTold } : {}) } };
    },
  }),
];
