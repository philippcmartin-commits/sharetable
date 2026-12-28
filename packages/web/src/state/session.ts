import { t } from '@sharetable/shared';
import type { SessionInfo } from '@sharetable/shared';
import { ApiError } from '../api/ApiError.ts';
import { isPassing } from '../api/patiently.ts';
import { allowRequests, call, setAround, setCsrfToken } from '../api/call.ts';
import { changeLanguage } from './language.ts';
import { isPageHeld, letPageGo } from './leaving.ts';
import { signInNote } from './signInNote.ts';
import { createStore, useStore } from './store.ts';
import { tellTabs } from './tabs.ts';

/** `offline`: the server can't be reached, so nobody knows yet. `ended`: it ended by itself. What was on the screen is kept for the same person, but nobody may see it. */
type Session = { state: 'loading' | 'setup' | 'signedOut' } | { state: 'offline'; message: string } | { state: 'signedIn' | 'ended'; info: SessionInfo };
export const session = createStore<Session>({ state: 'loading' });
export const useSession = (): Session => useStore(session);
/** Whose things are in memory. Also while they are covered. */
export const signedInAs = (): SessionInfo | null => { const now = session.get(); return now.state === 'signedIn' || now.state === 'ended' ? now.info : null; };
/** Counts up when the same person has signed in again. What was loaded before is too old then. */
export const renewed = createStore(0);

const AGAIN_MS = 10_000;
let again: ReturnType<typeof setTimeout> | undefined;
let turn = 0;
/** Asks who is signed in. After every sign-in, and when something about the account changed. Of several at once only the last one counts. */
export async function loadSession(): Promise<void> {
  clearTimeout(again);
  const mine = ++turn;
  const answer = await call('session').catch((error: unknown) => error);
  if (mine !== turn) return;
  if (answer instanceof Error) await nobody(answer); else arrive(answer as SessionInfo & { csrfToken: string });
}
function arrive(info: SessionInfo & { csrfToken: string }): void {
  const [before, wasCovered] = [signedInAs(), session.get().state === 'ended'];
  // Nothing may be sent in between, so this comes before the token.
  if (before && before.user.id !== info.user.id) { startAnew(); return; }
  // Seen with someone else's rights.
  if (before && wasCovered && JSON.stringify(before.viewingAs) !== JSON.stringify(info.viewingAs)) { startAnew(null); return; }
  // Chosen on another device. Nothing is on the screen yet that would be lost.
  if (!before && info.user.language !== null && changeLanguage(info.user.language)) return;
  setCsrfToken(info.csrfToken);
  allowRequests('all');
  session.set({ state: 'signedIn', info });
  if (wasCovered) renewed.set((times) => times + 1);
}
async function nobody(error: Error): Promise<void> {
  if (error instanceof ApiError && error.code === 'notSignedIn') {
    if (signedInAs()) { cover(); return; }
    const mine = turn;
    const { needed } = await call('setupState').catch(() => ({ needed: false }));
    if (mine === turn) session.set({ state: needed ? 'setup' : 'signedOut' });
    return;
  }
  // One request that failed is no reason to take everything off the screen, with what was typed there.
  if (signedInAs() && isPassing(error)) { again = setTimeout(() => { void loadSession(); }, AGAIN_MS); return; }
  session.set({ state: 'offline', message: error.message });
}
/** After signing in, with whatever form. Other tabs share the session, so they look too. */
export async function sessionBegun(): Promise<void> { tellTabs('signedIn'); await loadSession(); }

/** Nobody knows here which of them it was. */
export const endedText = (): string => t('You were signed out, for example because your role has changed or because you were away for long.');

/** The session ended by itself. Only something unsaved is a reason to keep the page in memory: the next one at this computer can be somebody else. */
function cover(): void {
  const info = signedInAs();
  turn += 1;
  passwordQuestion.get()?.(false);
  if (!info) { session.set({ state: 'signedOut' }); return; }
  if (session.get().state === 'ended') return;
  // Whoever has just set a new password reads that it is saved. That ended the session too.
  if (!isPageHeld()) { if (!signInNote.read()) signInNote.leave(endedText()); startAnew(null); return; }
  allowRequests('signIn');
  session.set({ state: 'ended', info });
}
/** Drops everything of the person before: what is on the screen, in memory, typed, or still on its way. A new page is the only sure way. null: the same address, with a code that is behind the "#". */
function startAnew(path: string | null = '/'): void {
  turn += 1;
  clearTimeout(again);
  allowRequests('nothing');
  letPageGo();
  passwordQuestion.set(null);
  session.set({ state: 'loading' });
  if (path === null) location.reload(); else location.replace(path);
}
/** Fails if the person is still signed in afterwards. Then nothing has changed. */
export async function signOut(): Promise<void> {
  try { await call('signOut'); } catch (error) { if (!(error instanceof ApiError) || error.code !== 'notSignedIn') throw error; }
  tellTabs('signedOut');
  startAnew();
}
/** From the page that covers everything. The session is over already; if this browser has a new one, it ends too. null: the same address afterwards, for a link that is for somebody else. */
export async function changeAccount(path: string | null = '/'): Promise<void> {
  await call('signOut').catch(() => {});
  tellTabs('signedOut');
  startAnew(path);
}

/** Whether a dialog asks for the password, and what to tell whoever waits for it. */
export const passwordQuestion = createStore<((entered: boolean) => void) | null>(null);
let asking: Promise<boolean> | null = null;
setAround({
  signedOut: cover,
  // Several requests at once ask once.
  confirm: () => asking ??= new Promise<boolean>((resolve) => { passwordQuestion.set(() => resolve); }).finally(() => { asking = null; passwordQuestion.set(null); }),
});

/** Called once, by the app. Another tab signed in or out, or the browser shows a page again that it had put aside. */
export function followBrowser(tabs: (hear: (news: 'signedIn' | 'signedOut') => void) => () => void): () => void {
  const leave = tabs((news) => { if (news === 'signedIn') void loadSession(); else if (signedInAs()) startAnew(); });
  const shown = (event: PageTransitionEvent): void => { if (!event.persisted) return; if (session.get().state === 'loading') location.reload(); else void loadSession(); };
  addEventListener('pageshow', shown);
  return () => { leave(); removeEventListener('pageshow', shown); };
}
