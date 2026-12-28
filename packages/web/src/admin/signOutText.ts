import { list, t, tCount } from '@sharetable/shared';
import { signedInAs } from '../state/session.ts';

const NAMED = 3;
interface Concerned { id: string; name: string }
/** The people without this one, as a list in words. */
function othersAmong(concerned: readonly Concerned[], me: string | undefined): { count: number; names: string } {
  const others = concerned.filter(({ id }) => id !== me).map(({ name }) => name);
  const shown = others.length > NAMED + 1 ? [...others.slice(0, NAMED), tCount(others.length - NAMED, '{count} other', '{count} others')] : others;
  return { count: others.length, names: list(shown) };
}
/**
 * Stands in every dialog that changes groups or the rights of the installation, because the server ends the sessions of the people concerned at once.
 * Only the session that makes the change stays. Empty: nobody is concerned.
 */
export function signOutText(concerned: readonly Concerned[], me: string | undefined = signedInAs()?.user.id): string {
  const { count, names } = othersAmong(concerned, me);
  const own = count < concerned.length ? t('You stay signed in here, and have to sign in again everywhere else.') : '';
  return count === 0 ? own : `${tCount(count, '{names} will be signed out and has to sign in again.', '{names} will be signed out and have to sign in again.', { names })} ${own}`.trim();
}
/** For roles and separate rights in a workspace. Only the server knows whether somebody has less afterwards, because groups and other places count too. */
export function losesText(concerned: readonly Concerned[], me: string | undefined = signedInAs()?.user.id): string {
  const { count, names } = othersAmong(concerned, me);
  const own = count < concerned.length ? t('If you lose a right by this, you stay signed in here and have to sign in again everywhere else.') : '';
  if (count === 0) return own;
  const signedOut = tCount(count, 'If {names} loses a right by this, they will be signed out and have to sign in again.', 'Whoever of them loses a right by this will be signed out and has to sign in again: {names}.', { names });
  return `${signedOut} ${own}`.trim();
}
