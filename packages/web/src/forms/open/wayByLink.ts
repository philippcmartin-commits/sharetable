import type { FormView } from '@sharetable/shared';
import { ApiError } from '../../api/ApiError.ts';
import { call } from '../../api/call.ts';
import { bodyOf } from '../fill/way.ts';
import type { FormWay } from '../fill/way.ts';

/** Over what the server asks for, because both clocks begin at slightly different moments. */
const MARGIN_MS = 200;

/** For somebody with a link. `trap`: what stands in the field that no person sees. The secret only goes into requests for this form. */
export function wayByLink(secret: string, trap: () => string): FormWay {
  let [startedAt, soonestMs] = ['', 0];
  return {
    async read(): Promise<FormView> {
      const { startedAt: start, waitSeconds, ...form } = await call('lookForm', { body: { secret } });
      startedAt = start; soonestMs = performance.now() + waitSeconds * 1000 + MARGIN_MS;
      return form;
    },
    async send(values, key) {
      await new Promise((resolve) => { setTimeout(resolve, soonestMs - performance.now()); });
      return call('sendForm', { body: { secret, values, key, startedAt, trap: trap() } });
    },
    search: (fieldId, search) => call('formChoices', { body: { secret, fieldId, search, startedAt } }),
    upload: (fieldId, file, onProgress, signal) => call('uploadToForm', { params: { fieldId }, body: bodyOf(file), formSecret: secret, onProgress, signal }),
    people: () => Promise.resolve([]),
  };
}
/** Unknown, switched off, over, full, or cut short when it was copied: all say the same. */
export const isClosed = (error: unknown): boolean => error instanceof ApiError && (error.code === 'notFound' || error.code === 'invalidRequest');
