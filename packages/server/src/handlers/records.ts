import type { DeleteAnswer, Id, WriteAnswer } from '@toastable/shared';
import type { Gate } from '../data/gate.ts';
import { prepareCreate, prepareWrite, queryRecords, readRecord, readWritten } from '../data/query/read.ts';
import { moment } from '../data/query/moment.ts';
import type { Reads } from '../data/query/read.ts';
import { listRecords } from '../data/query/list.ts';
import { namingAsSent, withFieldIds } from '../data/query/fieldNames.ts';
import type { FindField } from '../data/query/fieldNames.ts';
import { hiddenFields } from '../data/query/showing.ts';
import { recordHistory } from '../data/query/history.ts';
import { restoreValue } from '../data/query/restoreValue.ts';
import { once } from '../data/records/idempotency.ts';
import type { Done } from '../data/records/idempotency.ts';
import type { Alongside, Written } from '../data/records/write.ts';
import { linkNamed, Room } from '../data/files/copies.ts';
import type { FileParts } from '../data/files/copies.ts';
import { createRecords, deleteRecords, duplicateRecords, linkNewRecords, updateRecords, upsertRecords } from '../data/records/write.ts';
import type { HandlerInput, Handlers } from '../http/server.ts';
import { gateFor, pathId } from './content.ts';
import type { ContentContext } from './content.ts';

type Name = 'queryRecords' | 'listRecords' | 'readRecord' | 'createRecords' | 'updateRecords' | 'upsertRecords' | 'duplicateRecords' | 'linkNewRecords' | 'deleteRecords' | 'readHiddenFields' | 'recordHistory' | 'restoreValue';
/** `reads` with the same store. One for the whole server, so that the read limits count everything. */
export interface RecordsContext extends ContentContext { reads: Reads; /** For files that belong to a copy. */ copies: FileParts }
type WriteName = 'createRecords' | 'updateRecords' | 'upsertRecords';
/** In the audit log. */
const OPTIONS_NAMED = 20;
type Sent = readonly { fields: Readonly<Record<string, unknown>> }[];

export function recordHandlers(context: RecordsContext): Pick<Handlers, Name> {
  const { store, reads, copies } = context;

  /** Everything that could stop the answer is checked before the write, so a saved change never looks like a failed one. */
  function write<N extends WriteName>(name: N, input: HandlerInput<N>, work: (request: { gate: Gate; tableId: Id<'table'>; find: FindField; alongside: Alongside }) => Written): { gate: Gate; tableId: Id<'table'>; done: Done } {
    const gate = gateFor(context, input);
    const tableId = pathId(input, 'tableId');
    const { records, namesInAnswer } = input.body as { records: Sent; namesInAnswer: boolean };
    const find = (name === 'createRecords' ? prepareCreate : prepareWrite)(reads, gate, tableId, records.length, namesInAnswer);
    const done = once(store, gate, { key: input.idempotencyKey, request: [name, tableId, input.body] }, (keep) => {
      // The history of a record shows the cell, but not that the field got an option.
      const alongside: Alongside = (written, stage) => { keep(written, stage); if (stage.newOptions.length > 0) input.note({ newOptions: stage.newOptions.slice(0, OPTIONS_NAMED) }); };
      return namingAsSent(find, records, () => doneBy(work({ gate, tableId, find, alongside })));
    });
    return { gate, tableId, done };
  }
  const answer = ({ gate, tableId, done }: { gate: Gate; tableId: Id<'table'>; done: Done }, names: boolean): WriteAnswer => readWritten(reads, gate, tableId, done.ids, names);

  return {
    async queryRecords(input) {
      await store.memory.ready(pathId(input, 'tableId'));
      return queryRecords(reads, gateFor(context, input), pathId(input, 'tableId'), input.body);
    },
    readRecord: (input) => readRecord(reads, gateFor(context, input), pathId(input, 'tableId'), pathId(input, 'recordId')),
    async listRecords(input) {
      await store.memory.ready(pathId(input, 'tableId'));
      return listRecords(reads, gateFor(context, input), pathId(input, 'tableId'), input.body);
    },
    readHiddenFields: (input) => hiddenFields(reads, gateFor(context, input), { tableId: pathId(input, 'tableId'), viewId: pathId(input, 'viewId'), recordId: pathId(input, 'recordId') }),
    recordHistory: (input) => recordHistory(reads, gateFor(context, input), pathId(input, 'tableId'), pathId(input, 'recordId'), input.query.before),
    restoreValue(input) {
      const [gate, tableId] = [gateFor(context, input), pathId(input, 'tableId')];
      prepareWrite(reads, gate, tableId, 1, false);
      const { records } = restoreValue(store, gate, { tableId, recordId: pathId(input, 'recordId'), ...input.body });
      return readWritten(reads, gate, tableId, records.map((record) => record.id), false);
    },
    createRecords(input) {
      const { records, convertText, namesInAnswer } = input.body;
      const written = write('createRecords', input, ({ gate, tableId, find, alongside }) => createRecords(store, gate, { tableId, convertText, records: withIds(find, records) }, alongside));
      if (!written.gate.table(written.tableId).addsOnly) return answer(written, namesInAnswer);
      // Not even a number or a default value: they would say something about the table.
      return { records: [], added: records.flatMap(({ fields }, index) => { const id = written.done.ids[index]; return id ? [{ id, fields }] : []; }), readAt: moment() };
    },
    updateRecords(input) {
      const { records, convertText, namesInAnswer } = input.body;
      return answer(write('updateRecords', input, ({ gate, tableId, find, alongside }) => updateRecords(store, gate, { tableId, convertText, records: withIds(find, records) }, alongside)), namesInAnswer);
    },
    upsertRecords(input) {
      const { matchBy, records, convertText, namesInAnswer } = input.body;
      const written = write('upsertRecords', input, ({ gate, tableId, find, alongside }) =>
        upsertRecords(store, gate, { tableId, convertText, matchBy: matchBy.map((key, index) => find(key, ['matchBy', index]).id), records: withIds(find, records) }, alongside));
      const { records: seen, readAt } = answer(written, namesInAnswer);
      // A repeat can come when the person no longer sees what they created.
      return { records: seen, readAt, created: written.done.created.filter((created) => seen.some((record) => record.id === created)) };
    },
    async duplicateRecords(input) {
      const [gate, tableId] = [gateFor(context, input), pathId(input, 'tableId')];
      prepareWrite(reads, gate, tableId, input.body.ids.length, false);
      let files: string[] = [];
      const done = once(store, gate, { key: input.idempotencyKey, request: ['duplicateRecords', tableId, input.body] }, (alongside) => {
        const written = duplicateRecords(store, gate, { tableId, ids: input.body.ids }, new Room(store.db, copies), alongside);
        files = written.files;
        return { ...doneBy(written), leftOut: written.leftOut };
      });
      // The records are saved. What fails here is tried again with the next look at the syncs, and gets into the log there.
      await linkNamed(store.db, copies.files, files);
      return { ...readWritten(reads, gate, tableId, done.ids, false), leftOut: done.leftOut ?? [] };
    },
    linkNewRecords(input) {
      const [gate, tableId, recordId, fieldId] = [gateFor(context, input), pathId(input, 'tableId'), pathId(input, 'recordId'), pathId(input, 'fieldId')];
      prepareWrite(reads, gate, tableId, 1, false);
      const done = once(store, gate, { key: input.idempotencyKey, request: ['linkNewRecords', tableId, recordId, fieldId, input.body] }, (alongside) =>
        doneBy(linkNewRecords(store, gate, { tableId, recordId, fieldId, ...input.body }, alongside)));
      return { ...readWritten(reads, gate, tableId, done.ids, false), created: done.created };
    },
    deleteRecords(input): DeleteAnswer {
      const gate = gateFor(context, input);
      const tableId = pathId(input, 'tableId');
      const { ids } = input.body;
      prepareWrite(reads, gate, tableId, 0, false);
      // Inside the transaction, where the entry in the audit log is saved too.
      const noted = (written: Written): void => { input.note({ recordIds: written.records.map((record) => record.id) }); };
      const done = once(store, gate, { key: input.idempotencyKey, request: ['deleteRecords', tableId, input.body] }, (alongside) =>
        doneBy(deleteRecords(store, gate, { tableId, ids }, (written, stage) => { alongside(written, stage); noted(written); })));
      if (done.repeated) input.note({ recordIds: done.ids, repeated: true });
      return { ids: done.ids };
    },
  };
}
const withIds = <T extends Sent[number]>(find: FindField, records: readonly T[]) => records.map((record, index) => ({ ...record, fields: withFieldIds(find, record.fields, ['records', index, 'fields']) }));
const doneBy = (written: Written & { created?: Id<'record'>[] }): Done => ({ ids: written.records.map((record) => record.id), created: written.created ?? [] });
