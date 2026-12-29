import { t } from '@toastable/shared';
import type { RouteName } from '@toastable/shared';
import { ApiError } from './ApiError.ts';

/** Begins what stands in place of the ID of a base for somebody who only has a link. */ export const HANDLE = 'by-link-';
/** Also for a page behind it (`door.ts`). */
export const isByLink = (baseId: string): boolean => baseId.startsWith(HANDLE);
/** How many records one request can change. */
export const mostAtOnce = (baseId: string): number => (isByLink(baseId) ? 1 : 50);

export interface Asked { params?: Record<string, string>; body?: unknown }
export interface Through { name: RouteName; body: Record<string, unknown>; /** The answer as the rest of the app knows it. */ read: (answer: unknown) => unknown }
/** What `linkWay.ts` does. It says so itself, because only an interface by link needs it, and `call.ts` is on every page. */
interface Way { through(name: RouteName, asked: Asked): Through | null; doubt(baseId: string): void }
let way: Way | null = null;
export const setLinkWay = (next: Way): void => { way = next; };

/** The same question, as a stranger may ask it. null: it isn't about a link. */
export function throughLink(name: RouteName, asked: Asked): Through | null {
  if (!isByLink(asked.params?.['baseId'] ?? '')) return null;
  const found = way?.through(name, asked);
  if (!found) throw new ApiError('notAllowed', t('This isn\'t possible with a link.'));
  return found;
}
/** `call.ts` says so when a link leads to nothing. */
export const doubtLink = (baseId: string): void => { way?.doubt(baseId); };
