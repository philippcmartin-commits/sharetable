import { list, t } from '@sharetable/shared';
import type { ChosenTableView, TokenRight, TokenView } from '@sharetable/shared';

export type TokenRights = Pick<TokenView, 'canWrite' | 'canWriteScripts'>;
/** A token that only reads writes no scripts either. Allowing changes again doesn't bring scripts back by itself. */
export const withWriting = ({ canWriteScripts }: TokenRights, canWrite: boolean): TokenRights => ({ canWrite, canWriteScripts: canWrite && canWriteScripts });
export const rightsText = ({ canWrite, canWriteScripts }: TokenRights): string => (canWriteScripts ? t('May change things and write scripts') : canWrite ? t('May change things') : t('Read only'));

/** What can be ticked for one table, in the order of the screen. */
export const RIGHT_TEXTS: readonly { right: TokenRight; label: string; word: string }[] = [
  { right: 'read', label: t('Read records'), word: t('read|right') },
  { right: 'create', label: t('Add records'), word: t('add|right') },
  { right: 'change', label: t('Change records'), word: t('change|right') },
  { right: 'delete', label: t('Delete records'), word: t('delete|right') },
  { right: 'comments', label: t('Read and write comments'), word: t('comments|right') },
  { right: 'files', label: t('Open files, and add them where it changes records'), word: t('files|right') },
  { right: 'structure', label: t('Change fields, views and forms'), word: t('structure|right') },
];
const ORDER = RIGHT_TEXTS.map(({ right }) => right);

export type Preset = 'none' | 'read' | 'write' | 'add' | 'own';
const PRESETS: Readonly<Record<Exclude<Preset, 'own'>, readonly TokenRight[]>> = { none: [], read: ['read'], write: ['read', 'create', 'change', 'delete'], add: ['create'] };
export const PRESET_TEXTS: readonly (readonly [Preset, string])[] = [['none', t('Not in the token')], ['read', t('Only read')], ['write', t('Read and write')], ['add', t('Only add')], ['own', t('Choose single rights')]];
const isSame = (one: readonly TokenRight[], other: readonly TokenRight[]): boolean => one.length === other.length && one.every((right) => other.includes(right));
export const presetOf = (rights: readonly TokenRight[]): Preset => (Object.keys(PRESETS) as Exclude<Preset, 'own'>[]).find((name) => isSame(PRESETS[name], rights)) ?? 'own';
/** Single rights begin with what was there, or with reading. */
export const rightsFor = (preset: Preset, before: readonly TokenRight[]): readonly TokenRight[] => (preset === 'own' ? (before.length > 0 ? before : PRESETS.read) : PRESETS[preset]);

/** Everything but adding needs reading, so it comes along, and goes along. */
export function withRight(rights: readonly TokenRight[], right: TokenRight, isOn: boolean): TokenRight[] {
  const next = new Set(rights);
  if (isOn) { next.add(right); if (right !== 'create') next.add('read'); } else next.delete(right);
  return ORDER.filter((one) => next.has(one) && (next.has('read') || one === 'create'));
}

/** "read and write, comments", in the middle of a sentence. */
export function tableRightsText(rights: readonly TokenRight[]): string {
  if (isSame(rights, PRESETS.read)) return t('only read');
  if (isSame(rights, PRESETS.add)) return t('only add');
  const writes = PRESETS.write.every((right) => rights.includes(right));
  const single = RIGHT_TEXTS.filter(({ right }) => rights.includes(right) && !(writes && PRESETS.write.includes(right))).map(({ word }) => word);
  return [...(writes ? [t('read and write')] : []), ...single].join(', ');
}

export const CLOSED_BASE = t('A base you cannot open');
export const CLOSED_TABLE = t('A table you cannot open');
/** What a token may do, a line for whole bases and one for each base with single tables: "Productions: Clients (only read), Projects (read and write)". */
export function reachLines({ bases, tables, ...rights }: TokenRights & { bases: readonly (string | null)[]; tables: readonly ChosenTableView[] }): string[] {
  const inBase = new Map<string, ChosenTableView[]>();
  for (const table of tables) inBase.set(table.baseId, [...inBase.get(table.baseId) ?? [], table]);
  const lines = [...inBase.values()].map((some) => `${some[0]?.baseName ?? CLOSED_BASE}: ${some.map(({ tableName, rights: own }) => `${tableName ?? CLOSED_TABLE} (${tableRightsText(own)})`).join(', ')}`);
  if (bases.length > 0) lines.unshift(`${list(bases.map((name) => name ?? CLOSED_BASE))} · ${rightsText(rights)}`);
  return lines.length > 0 ? lines : [t('Nothing at the moment: its bases and tables are deleted')];
}
