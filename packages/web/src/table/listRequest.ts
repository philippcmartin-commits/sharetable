import { locale } from '@sharetable/shared';
import type { ApiRecord, BodyInput, Id, ListAnswer } from '@sharetable/shared';
import { call } from '../api/call.ts';
import { bothOf } from './viewConfig.ts';
import type { AskedFilter } from './viewConfig.ts';

export type Asked = BodyInput<'listRecords'>;
/** What the list is made of. Everything but the list and the places in it. */
export type ListAsk = Pick<Asked, 'viewId' | 'filter' | 'search' | 'sort' | 'group' | 'fields' | 'summaries' | 'colors'>;
/** Only a part of the list, for example what lies in the visible weeks. `fits`: whether a record can be in it, so that changes elsewhere don't open the list again. */
export interface Part { filter: AskedFilter; fits: (record: ApiRecord) => boolean }
/** Everything that a list depends on. The server only knows a list together with it. */
export interface Wish { ask: ListAsk | null; part: Part | null }

export function requestList(params: { baseId: Id<'base'>; tableId: Id<'table'> }, { ask, part }: Wish, place: Partial<Asked>): Promise<ListAnswer> {
  return call('listRecords', { params, body: { ...ask, ...(ask?.search ? { place: placeOf(locale()) } : {}), ...(part ? { filter: bothOf(ask?.filter as AskedFilter | undefined, part.filter) } : {}), ...place } });
}
/** A browser can say more about itself, such as how phone books are sorted. */
export function placeOf(locale: string): string {
  const { language, script, region } = new Intl.Locale(locale);
  return [language, script, region].filter(Boolean).join('-');
}
/** Whether two of them choose the same records, whatever their order. */
export const choosesSame = (one: Wish | null, other: Wish | null): boolean => chooses(one) === chooses(other);
const chooses = (wish: Wish | null): string => JSON.stringify([wish?.ask?.viewId, wish?.ask?.filter, wish?.ask?.search ?? '', wish?.part?.filter]);
