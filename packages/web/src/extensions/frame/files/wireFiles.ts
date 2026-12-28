import { t } from '@sharetable/shared';
import type { FramePicture, ReadAttachment } from '@sharetable/shared';
import type { AppSide } from '@sharetable/extension-kit/host';
import { ApiError, messageOf } from '../../../api/ApiError.ts';
import { renewFor } from '../../../files/renewed.ts';
import type { Renew } from '../../../files/renewed.ts';
import type { Held } from '../held.ts';
import { needWithin } from '../within.ts';
import { NotHere } from '../words.ts';
import { drawFile, hasPreview } from './draw.ts';
import { DrawingLine } from './line.ts';

/** A file that an extension has opened, with the others of its cell. */
export interface FileShown { files: readonly ReadAttachment[]; id: string; renew: Renew | undefined }
interface Wanted {
  heldFor: (table: string) => Held;
  /** Looks at the rights before and after `prepare`, and says what went wrong in words for the extension. */ step: <T>(look: () => Held, prepare: (held: Held) => Promise<void>, work: (held: Held) => Promise<T>) => Promise<T>;
  onFile: (shown: FileShown) => void; onRefused: ((text: string) => void) | undefined;
}
type HostFile = Parameters<AppSide['picture']>[1];

const renewIn = ({ base, table }: Held, { record, fieldId }: HostFile): Renew | undefined => renewFor({ baseId: base.id, tableId: table.id, recordId: record, fieldId });
/** The list with the address may have come long ago. By link it is over then, and the file gets one more try with a new one. */
async function drawIn(held: Held, wanted: HostFile, signal: AbortSignal): Promise<FramePicture | null> {
  try { return await drawFile(wanted.file, signal); } catch (error) {
    const renew = renewIn(held, wanted);
    if (!renew || !(error instanceof ApiError && error.code === 'notFound')) throw error;
    return drawFile(await renew(wanted.file.id), signal);
  }
}

/** Reading files for a frame. In a base the server knows only the person, so what the place shows is asked here, as for changes. */
export function wireFiles({ heldFor, step, onFile, onRefused }: Wanted): Pick<AppSide, 'openFile' | 'picture'> & { close: () => void } {
  const line = new DrawingLine();
  const look = (table: string, { fieldId }: HostFile) => (): Held => {
    const held = heldFor(table);
    if (!Object.values(held.fields).flat().some(({ id }) => id === fieldId)) throw new NotHere(t('There is no such file here'));
    return held;
  };
  const within = ({ record }: HostFile) => (held: Held): Promise<void> => needWithin(held, [record]);
  return {
    picture: (table, file) => (hasPreview(file.file) ? line.add(file.file, (signal) => step(look(table, file), within(file), (held) => drawIn(held, file, signal))) : Promise.resolve(null)),
    openFile(table, file) {
      step(look(table, file), within(file), async (held) => { onFile({ files: file.all, id: file.file.id, renew: renewIn(held, file) }); }).catch((error: unknown) => { onRefused?.(messageOf(error)); });
    },
    close() { line.close(); },
  };
}
