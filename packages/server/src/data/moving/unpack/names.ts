import { cutShort, nameSchema, phrase } from '@sharetable/shared';
import type { Leftovers } from '../parcel/left.ts';
import type { LeftOut } from '@sharetable/shared';

const [LONGEST, LONGEST_TEXT] = [255, 5000];
/** Made once: making one takes much longer than using it, and a base can bring tens of thousands of names. */
const usual = nameSchema(LONGEST);
/** Control characters and halves of a sign, which `nameSchema` refuses. */
const INVISIBLE = /[\p{Cc}\p{Cs}]/gu;

/** A name that a request could give, as near as possible to the wanted one. */
export function fittingName(wanted: string, instead: string, longest = LONGEST): string {
  const cleaned = (longest === LONGEST ? usual : nameSchema(longest)).safeParse([...wanted.replace(INVISIBLE, ' ').trim()].join('').slice(0, longest).replace(INVISIBLE, ''));
  return cleaned.success ? cleaned.data : instead;
}

/** Names that are there once: tables in a base, fields in a table. */
export class FreeNames {
  readonly #taken = new Set<string>();
  /** The last number for each name, so that a thousand equal ones don't try a thousand numbers each. */ readonly #numbers = new Map<string, number>();
  take(wanted: string, instead: string): string {
    const fitting = fittingName(wanted, instead);
    let name = fitting;
    for (let number = this.#numbers.get(fitting.toLowerCase()) ?? 2; this.#taken.has(name.toLowerCase()); number += 1) {
      name = `${cutShort(fitting, 240).trimEnd()} ${number}`;
      this.#numbers.set(fitting.toLowerCase(), number + 1);
    }
    this.#taken.add(name.toLowerCase());
    return name;
  }
}

/** A description as long as a request could give it. Says so if it had to be cut. */
export function fittingText(left: Leftovers, what: LeftOut['what'], where: string, wanted: string): string {
  if (wanted.length <= LONGEST_TEXT) return wanted;
  left.add({ where, what, how: 'changed', why: phrase('The description was too long and is cut'), original: wanted });
  return wanted.slice(0, LONGEST_TEXT);
}

/** Says so if the name had to change. */
export function named(left: Leftovers, what: LeftOut['what'], where: string, wanted: string, name: string): string {
  if (name !== wanted.trim()) left.add({ where, what, how: 'changed', why: phrase('It is called “{name}” here, because the name was empty, too long or there twice', { name }), original: wanted });
  return name;
}
