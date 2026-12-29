import { createStore, useStore } from './store.ts';

/** "Only this page", `?plain=1`: no sidebar and no heads, for a screen on the wall. It stays while somebody goes from page to page, until they ask for everything again. */
const isInAddress = (): boolean => typeof location !== 'undefined' && new URLSearchParams(location.search).get('plain') === '1';
const plain = createStore(isInAddress());
if (typeof addEventListener !== 'undefined') addEventListener('popstate', () => { plain.set(isInAddress()); });

export const usePlain = (): boolean => useStore(plain);
/** The same address with or without it. What stands behind the "#" stays behind it. */
export function plainAddress(path: string, isPlain: boolean): string {
  const [before = '', ...secret] = path.split('#');
  const [address = '', search = ''] = before.split('?');
  const query = search.split('&').filter((part) => part !== '' && part !== 'plain=1');
  if (isPlain) query.push('plain=1');
  return [address, query.length > 0 ? `?${query.join('&')}` : '', secret.length > 0 ? `#${secret.join('#')}` : ''].join('');
}
/** For whoever writes the address: keeps what is on. */
export const keptPlain = (path: string): string => plainAddress(path, plain.get());
export function setPlain(isPlain: boolean): void {
  if (plain.get() === isPlain) return;
  history.pushState(history.state, '', plainAddress(`${location.pathname}${location.search}${location.hash}`, isPlain));
  plain.set(isPlain);
}
