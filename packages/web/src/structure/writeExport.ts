import { t } from '@sharetable/shared';
import type { ExportProblem, ExportState, ExportWishes, Id } from '@sharetable/shared';
import { ApiError } from '../api/ApiError.ts';
import { call } from '../api/call.ts';

/** Why there is no file, and what helps. */
const PROBLEMS: Record<ExportProblem, string> = {
  changed: t('What you may see, or the fields, changed while the file was written. Try again.'),
  tooLarge: t('There is no room for the file. Whoever manages the settings can see how much the files take.'),
  stopped: t('The server was stopped before the file was complete. Try again.'),
  serverError: t('Something went wrong on the server. Its log has more.'),
};
interface Wanted extends ExportWishes { baseId: Id<'base'>; tableId: Id<'table'>; viewId: Id<'view'> | null }
const pause = (ms: number): Promise<void> => new Promise((resolve) => { setTimeout(resolve, ms); });

/** Asks for the file and waits for it. It goes on over a lost connection, and gives null as soon as nobody waits any more. */
export async function writeExport({ baseId, tableId, ...body }: Wanted, isWanted: () => boolean): Promise<ExportState | null> {
  const { id: exportId } = await call('createExport', { params: { baseId, tableId }, body });
  // Most files are there at once, a large one takes a minute.
  for (let wait = 200; ; wait = Math.min(wait * 1.5, 3000)) {
    await pause(wait);
    if (!isWanted()) return null;
    let state: ExportState;
    try { state = await call('readExportState', { params: { baseId, tableId, exportId } }); } catch (error) {
      if (error instanceof ApiError && error.code === 'offline') continue;
      throw error;
    }
    if (state.status === 'ready') return state;
    if (state.status === 'failed') throw new Error(PROBLEMS[state.problem ?? 'serverError']);
  }
}
