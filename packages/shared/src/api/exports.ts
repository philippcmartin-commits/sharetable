import { z } from 'zod';
import { idSchema } from '../model/ids.ts';
import type { Id } from '../model/ids.ts';

const EXPORT_SEPARATORS = [',', ';'] as const;
export type ExportSeparator = (typeof EXPORT_SEPARATORS)[number];
/**
 * With a view: its filter, order and shown fields. `markFormulas` puts an apostrophe in front of texts that a spreadsheet program would run. Excel only parts the
 * columns by itself if the separator is that of its region. `asShown`: numbers and dates as on the screen, in the language of the request; otherwise as programs read them.
 */
export const createExportSchema = z.strictObject({ viewId: idSchema('view').nullable(), markFormulas: z.boolean().default(true), separator: z.enum(EXPORT_SEPARATORS).default(','), asShown: z.boolean().default(false) });
export type ExportWishes = Omit<z.output<typeof createExportSchema>, 'viewId'>;

/**
 * changed: rights or fields changed while it was written, so the file could have shown too much. tooLarge: no room left for files.
 * stopped: the server was stopped. In all cases starting again is the way on.
 */
export type ExportProblem = 'changed' | 'tooLarge' | 'stopped' | 'serverError';
export interface ExportStarted { id: Id<'export'>; status: 'running' }
export interface ExportState {
  id: Id<'export'>; status: 'running' | 'ready' | 'failed'; filename: string;
  /** null unless it is ready. */ records: number | null; size: number | null;
  /** null unless it has failed. */ problem: ExportProblem | null;
  /** From then on it is unknown. */ expiresAt: string;
}
