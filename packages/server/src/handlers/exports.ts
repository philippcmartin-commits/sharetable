import type { Id } from '@sharetable/shared';
import { recoverExports } from '../data/exports/cleanUp.ts';
import type { Exports } from '../data/exports/exports.ts';
import { readExport, readExportState } from '../data/exports/read.ts';
import type { ExportPlace } from '../data/exports/read.ts';
import type { FileFolder } from '../data/files/folder.ts';
import type { RecordStore } from '../data/records/store.ts';
import { FileAnswer } from '../http/answers.ts';
import type { Ports } from '../http/ports.ts';
import type { HandlerInput, Handlers } from '../http/server.ts';
import { gateFor, pathId } from './content.ts';
import type { ContentContext } from './content.ts';

/** `exportFiles`: the same folder that `exports` writes to. */
interface ExportsContext extends ContentContext { exports: Exports; exportFiles: FileFolder }

export function exportHandlers(context: ExportsContext): Pick<Handlers, 'createExport' | 'readExportState' | 'readExport'> {
  const { store, exports, exportFiles } = context;
  const place = (input: Pick<HandlerInput, 'params'>): ExportPlace => ({ tableId: pathId(input, 'tableId'), exportId: pathId(input, 'exportId') });
  return {
    createExport: (input) => exports.start(() => gateFor(context, input), { tableId: pathId(input, 'tableId'), ...input.body }, input.auditLater()),
    readExportState: (input) => readExportState(store, gateFor(context, input), place(input)),
    async readExport(input) {
      const tableId: Id<'table'> = pathId(input, 'tableId');
      input.note({ tableId });
      return new FileAnswer(await readExport({ store, files: exportFiles }, gateFor(context, input), place(input)));
    },
  };
}

/** Call before the server takes requests. Exports that a stop cut off get their entry in the audit log now. */
export const recoverExportsAtStart = (store: RecordStore, exportFiles: FileFolder, audit: Ports['audit']): Promise<void> =>
  recoverExports({ store, files: exportFiles }, ({ userId, tableId, exportId, viewId }) => {
    audit({ action: 'export', userId, targetId: tableId, address: '', details: { exportId, viewId, reason: 'stopped', result: 'failed' } });
  });
