import type { CsvFile, Id, ImportFileChange, ImportView, ParcelFileView } from '@sharetable/shared';
import { call } from '../../api/call.ts';
import { withHelp } from '../problems.ts';

type ImportId = Id<'import'>;
/** What the server can do with files that wait to become a base. */
export interface DraftServer {
  begin(): Promise<ImportView>;
  read(id: ImportId): Promise<ImportView>;
  add(id: ImportId, file: File, how: { signal: AbortSignal; onProgress: (share: number) => void }): Promise<CsvFile | ParcelFileView>;
  change(id: ImportId, file: number, change: ImportFileChange): Promise<CsvFile | ParcelFileView>;
  remove(id: ImportId, file: number): Promise<unknown>;
  cancel(id: ImportId, workspaceId?: Id<'workspace'>): Promise<unknown>;
}
export function draftServer(workspaceId: Id<'workspace'>): DraftServer {
  const at = (importId: ImportId) => ({ workspaceId, importId });
  return {
    begin: () => withHelp(() => call('beginImport', { params: { workspaceId } })),
    read: (id) => withHelp(() => call('readImport', { params: at(id) })),
    add: (id, file, how) => {
      const body = new FormData();
      body.append('file', file, file.name);
      return withHelp(() => call('addImportFile', { params: at(id), body, ...how }));
    },
    change: (id, file, change) => withHelp(() => call('changeImportFile', { params: { ...at(id), fileNumber: String(file) }, body: change })),
    remove: (id, file) => withHelp(() => call('removeImportFile', { params: { ...at(id), fileNumber: String(file) } })),
    cancel: (id, where = workspaceId) => call('cancelImport', { params: { importId: id, workspaceId: where } }),
  };
}
