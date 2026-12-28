/** What a tab remembers until it is closed. In a browser that blocks cookies even looking at it fails, and then nothing is remembered. */
export const tabStorage = {
  read(key: string): string | null { try { return sessionStorage.getItem(key); } catch { return null; } },
  keep(key: string, value: string): void { try { sessionStorage.setItem(key, value); } catch { /* Only for this page, then. */ } },
  forget(key: string): void { try { sessionStorage.removeItem(key); } catch { /* Nothing is there. */ } },
};
/** false: the browser blocks cookies for this address, and nobody can stay signed in. `navigator.cookieEnabled` says true all the same (Edge and Chrome 159). */
export function mayRemember(): boolean {
  try { return typeof sessionStorage.length === 'number'; } catch { return false; }
}
