import type { Readable } from 'node:stream';
import { AppError, ROUTES } from '@sharetable/shared';
import type { Door, Id } from '@sharetable/shared';
import { readAttachment } from '../data/attachments/read.ts';
import { uploadAttachment } from '../data/attachments/upload.ts';
import type { CellPlace, FileContext, SentFile } from '../data/attachments/upload.ts';
import type { FileUrl } from '../data/cells/read.ts';
import { doorQuery } from '../data/gate.ts';
import { FileAnswer } from '../http/answers.ts';
import type { HandlerInput, Handlers } from '../http/server.ts';
import { gateFor, pathId } from './content.ts';
import type { ContentContext } from './content.ts';

/** Addresses of the files in one cell. */
const fileUrlIn = ({ door, ...place }: CellPlace & { baseId: Id<'base'>; door: Door }): FileUrl => (attachmentId) =>
  ROUTES.readAttachment.path.replace(/:(\w+)/g, (_, name: string) => ({ ...place, attachmentId } as Record<string, string>)[name] ?? '') + (door.via === 'page' ? `?${doorQuery(door)}` : '');

export function attachmentHandlers(context: ContentContext & FileContext): Pick<Handlers, 'uploadAttachment' | 'readAttachment'> {
  const place = (input: Pick<HandlerInput, 'params'>) => ({ baseId: pathId(input, 'baseId'), tableId: pathId(input, 'tableId'), recordId: pathId(input, 'recordId'), fieldId: pathId(input, 'fieldId') });
  return {
    uploadAttachment: (input) => uploadAttachment(context, () => gateFor(context, input), place(input), () => sentFile(input), fileUrlIn({ ...place(input), door: input.door })),
    readAttachment: async (input) => new FileAnswer(await readAttachment(context, gateFor(context, input), { ...place(input), attachmentId: pathId(input, 'attachmentId') })),
  };
}

/** The one file of a request, taken in piece by piece. */
export async function sentFile({ upload, checkAgain }: Pick<HandlerInput, 'upload' | 'checkAgain'>, mostBytes?: number): Promise<SentFile> {
  const part = await upload(mostBytes).catch(broken);
  if (!part) throw new AppError('invalidRequest', 'Send one file as multipart/form-data');
  return { filename: part.filename ?? '', content: complete(part.file, checkAgain) };
}
/** Whatever the parser says about the form is about what was sent. Without this it would look like a mistake of the server. */
function broken(error: unknown): never {
  if (error instanceof AppError || (error instanceof Error && 'statusCode' in error)) throw error;
  throw new AppError('invalidRequest', 'This form could not be read');
}
/** Only errors while reading. Those of whoever stores the parts come from the other side and stay as they are. */
async function* unbroken(parts: AsyncIterable<Uint8Array>): AsyncGenerator<Uint8Array> {
  const reading = parts[Symbol.asyncIterator]();
  try {
    for (let next = await reading.next().catch(broken); !next.done; next = await reading.next().catch(broken)) yield next.value;
  } finally { await reading.return?.(); }
}
/** The parser cuts off a file that is too large and ends it like a normal one. `checkAgain`: whoever signed out meanwhile leaves no file behind. */
async function* complete(file: Readable & { truncated: boolean }, checkAgain: () => void): AsyncGenerator<Uint8Array> {
  // When reading stops early, the rest is still taken in and thrown away. Otherwise the browser would wait and never read our answer.
  try { yield* unbroken(file.iterator({ destroyOnReturn: false })); } finally { file.resume(); }
  if (file.truncated) throw new AppError('tooLarge', 'This file is too large');
  checkAgain();
}
