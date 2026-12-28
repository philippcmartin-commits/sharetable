import type { SsoLeaving, SsoOffer } from '@sharetable/shared';
import { call } from '../api/call.ts';
import { useLoad } from '../parts/useLoad.ts';
import { placeFrom } from '../state/place.ts';
import type { Place } from '../state/place.ts';
import { tabStorage } from '../state/storage.ts';

/** With what people can sign in here. null: not known yet, or the question failed. Then there is still the password. */
export const useOffer = (): SsoOffer | null => useLoad('sso-offer', () => call('ssoOffer')).data;
export const leaveFor = ({ address }: SsoLeaving): void => { location.assign(address); };

const PLACE = 'signInPlace';
/** Where the person wanted to go, for after the way to the provider and back. Only in this tab, and without what stands behind the "#". */
export const keepPlace = (): void => { tabStorage.keep(PLACE, `${location.pathname}${location.search}`); };
export function takePlace(): Place {
  const kept = tabStorage.read(PLACE);
  tabStorage.forget(PLACE);
  return placeOf(kept);
}
/** Only places of the app. Those that need a code behind the "#" are none any more. */
export function placeOf(kept: string | null): Place {
  const [path = '', search = ''] = (kept ?? '').split('?');
  const place = placeFrom(path, '', search);
  return ['setup', 'invite', 'reset', 'sso'].includes(place.page) ? { page: 'home' } : place;
}
