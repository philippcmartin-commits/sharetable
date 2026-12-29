import { z } from 'zod';

/** Every stored object has a stable ID: a three-letter prefix and 14 random characters. */
export const ID_PREFIXES = {
  workspace: 'wsp', base: 'app', table: 'tbl', field: 'fld', view: 'viw', record: 'rec', option: 'sel',
  interface: 'itf', page: 'pag', automation: 'wfl', step: 'stp', run: 'run', user: 'usr', group: 'grp',
  role: 'rol', rule: 'rul', grant: 'gra', token: 'tok', attachment: 'att', comment: 'com', session: 'ses',
  invite: 'inv', export: 'exp', formLink: 'fln', secret: 'sec', notification: 'ntf', mail: 'mai', move: 'mov', import: 'imp', snapshot: 'snp', sync: 'syn',
  extension: 'ext', extensionPlace: 'exl', provider: 'prv', tie: 'tie', viewLink: 'vln', picture: 'pic',
} as const;

export type IdKind = keyof typeof ID_PREFIXES;
export type Id<K extends IdKind> = `${(typeof ID_PREFIXES)[K]}${string}`;

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
const ID_RANDOM_LENGTH = 14;

export function newId<K extends IdKind>(kind: K): Id<K> {
  let out = '';
  while (out.length < ID_RANDOM_LENGTH) {
    for (const byte of crypto.getRandomValues(new Uint8Array(ID_RANDOM_LENGTH * 2))) {
      // 248 is the largest multiple of 62 below 256; higher bytes would favour some letters.
      if (byte < 248 && out.length < ID_RANDOM_LENGTH) out += ALPHABET[byte % 62];
    }
  }
  return `${ID_PREFIXES[kind]}${out}` as Id<K>;
}

export function isId<K extends IdKind>(kind: K, value: unknown): value is Id<K> {
  return typeof value === 'string'
    && value.length === 3 + ID_RANDOM_LENGTH
    && value.startsWith(ID_PREFIXES[kind])
    && /^[A-Za-z0-9]+$/.test(value);
}

export const idSchema = <K extends IdKind>(kind: K) =>
  // For programs, no text: the app never makes up an ID.
  z.custom<Id<K>>((value) => isId(kind, value), { message: `Expected an ID starting with "${ID_PREFIXES[kind]}"` })
    // For `jsonSchemaOf`, no text.
    .describe(`ID like ${ID_PREFIXES[kind]}…`);
