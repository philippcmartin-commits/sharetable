import type { Id } from '@sharetable/shared';

const SIGNS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
/** For what gets its ID in the app, because the server takes it as a whole. Built like all IDs; the one in `shared` would bring its schemas along. */
export function newId(prefix: 'sel'): Id<'option'>;
export function newId(prefix: 'stp'): Id<'step'>;
export function newId(prefix: string): string {
  let id = '';
  while (id.length < 14) for (const byte of crypto.getRandomValues(new Uint8Array(20))) if (byte < 248 && id.length < 14) id += SIGNS[byte % 62];
  return `${prefix}${id}`;
}
