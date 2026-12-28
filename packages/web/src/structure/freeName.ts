import { t } from '@sharetable/shared';

const LONGEST = 255;
/** "Status copy", "Status copy 2" and so on, in the language of whoever makes the copy. The server doesn't take a name twice, whether in capitals or not. */
export function freeName(wanted: string, taken: readonly string[]): string {
  const known = new Set(taken.map((name) => name.toLowerCase()));
  for (let number = 1; ; number += 1) {
    const end = number === 1 ? '' : ` ${number}`;
    const name = `${wanted.slice(0, LONGEST - end.length)}${end}`;
    if (!known.has(name.toLowerCase())) return name;
  }
}
export const copyName = (name: string, taken: readonly string[]): string => freeName(t('{name} copy', { name: name.slice(0, LONGEST - 10) }), taken);
