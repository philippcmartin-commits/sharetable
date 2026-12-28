import { createHmac } from 'node:crypto';
import type { Id } from '@sharetable/shared';
import { addressKey } from './addresses.ts';
import { HOUR, MINUTE } from './context.ts';
import type { Accounts } from './context.ts';
import { SLOWDOWNS, brake, release, succeeded } from './limits.ts';
import type { Brake } from './limits.ts';
import { hashSecret, sameText } from './secrets.ts';

/*
 * What a stranger with a link to look at an interface has to prove, and what they get for it. Nothing of it is stored: the server signs it and knows
 * its own signature again. With another password, or none, everything that was signed before is void.
 */
type Context = Pick<Accounts, 'data' | 'clock' | 'encryptionKey' | 'passwords'>;
type Link = { id: Id<'viewLink'>; passwordHash: string | null };

/** Whoever has a page open goes on for so long without the password. */
const PASS_MS = 12 * HOUR;
/** An address stays the same for this long, so that asking for new records doesn't load every picture again. It is good for one to two times as long. */
const FILE_MS = 10 * MINUTE;

const signed = ({ encryptionKey }: Pick<Context, 'encryptionKey'>, what: 'pass' | 'file', link: Link, parts: readonly (string | number)[]): string => {
  const key = createHmac('sha256', encryptionKey).update(`view link ${what}`).digest(); // no text
  return createHmac('sha256', key).update(JSON.stringify([link.id, link.passwordHash, ...parts])).digest('base64url');
};

/** For whoever knows the password. null: the link has none. */
export function passFor(context: Pick<Context, 'clock' | 'encryptionKey'>, link: Link): string | null {
  if (link.passwordHash === null) return null;
  const until = String(context.clock().getTime() + PASS_MS);
  return `${until}.${signed(context, 'pass', link, [until])}`;
}
export function passFits(context: Pick<Context, 'clock' | 'encryptionKey'>, link: Link, pass: string | undefined): boolean {
  if (link.passwordHash === null) return true;
  const [, until = '', proof = ''] = /^(\d{1,15})\.([\w-]{43})$/.exec(pass ?? '') ?? [];
  return isAhead(context, until, PASS_MS) && sameText(signed(context, 'pass', link, [until]), proof);
}
/** A moment further away than any that we give: the clock of the PC was changed. */
const isAhead = ({ clock }: Pick<Context, 'clock'>, until: string, mostMs: number): boolean => { const left = Number(until) - clock().getTime(); return until !== '' && left > 0 && left <= mostMs; };

/** `file`: page, place on it, record, field and file. */
export function signFile(context: Pick<Context, 'clock' | 'encryptionKey'>, link: Link, file: readonly string[]): { until: string; proof: string } {
  const until = String((Math.floor(context.clock().getTime() / FILE_MS) + 2) * FILE_MS);
  return { until, proof: signed(context, 'file', link, [until, ...file]) };
}
export const fileFits = (context: Pick<Context, 'clock' | 'encryptionKey'>, link: Link, file: readonly string[], { until, proof }: { until: string; proof: string }): boolean =>
  isAhead(context, until, 2 * FILE_MS) && sameText(signed(context, 'file', link, [until, ...file]), proof);

/**
 * Whether the password is right. It takes the same time and counts the same whether there is such a link or not, so guessing says nothing about it.
 * One place that guesses is slowed down long before others who know the password are.
 */
export async function viewPasswordFits(context: Context, secret: string, link: Link | null, password: string, address: string): Promise<boolean> {
  const brakes = brake(context, brakesFor(secret, address));
  let isRight: boolean;
  try { isRight = await context.passwords.verify(link?.passwordHash ?? null, password); } catch (error) { release(context, brakes); throw error; }
  if (isRight) succeeded(context, brakes);
  return isRight;
}
function brakesFor(secret: string, address: string): Brake[] {
  const { own, network } = addressKey(address);
  const link = `viewLink:${hashSecret(secret)}`;
  const fromHere: Brake = { bucket: `${link}:${network ?? own}`, slowdown: SLOWDOWNS.accountAtAddress, personal: true };
  return [
    fromHere, { bucket: `viewLink:address:${own}`, slowdown: SLOWDOWNS.address }, ...(network ? [{ bucket: `viewLink:network:${network}`, slowdown: SLOWDOWNS.network }] : []),
    { bucket: link, slowdown: SLOWDOWNS.account, unlessFreeIn: fromHere },
  ];
}
