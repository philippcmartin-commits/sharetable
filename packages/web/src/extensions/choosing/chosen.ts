import { fitsSetting, t } from '@sharetable/shared';
import type { BaseDescription, Change, ExtensionManifest, ExtensionUse, FieldDescription, Id, TableDescription, UsableVersions } from '@sharetable/shared';
import { conditionsIn } from '../../table/viewConfig.ts';

export type Source = ExtensionUse['sources'][number];
export type TableNeed = ExtensionManifest['needs']['tables'][number];
export type FieldNeed = TableNeed['fields'][number];
type Table = Pick<TableDescription, 'id' | 'name' | 'fields' | 'primaryFieldId'>;
type FieldId = Id<'field'>;

export const NOTHING_CHOSEN: ExtensionUse = { extensionId: null, version: 'newest', sources: [], settings: {} };
export const fittingFields = ({ types }: Pick<FieldNeed, 'types'>, table: Pick<Table, 'fields'>): FieldDescription[] => table.fields.filter(({ type }) => types.includes(type));
/** The version that a place gets. undefined: it isn't there any more. */
export const versionOf = <V extends { version: number }>({ version }: Pick<ExtensionUse, 'version'>, all: readonly V[]): V | undefined => (
  version === 'newest' ? all.toSorted((a, b) => b.version - a.version)[0] : all.find((one) => one.version === version));
export const manifestFor = (use: Pick<ExtensionUse, 'version'>, all: UsableVersions['versions']): ExtensionManifest | undefined => versionOf(use, all)?.manifest;

/** The list of fields with exactly what stands for something, and what conditions and order use besides. Nobody can change a field before somebody allows it. */
function settledSource(one: Source): Source {
  const before = new Map(one.source.fields.map((field) => [field.fieldId, field]));
  const fields = Object.fromEntries(Object.entries(one.fields).filter(([, ids]) => ids.length > 0));
  const named = [...new Set(Object.values(fields).flat())];
  const used = [...new Set([...conditionsIn(one.source.filter), ...one.source.sort].map(({ fieldId }) => fieldId))].filter((id) => !named.includes(id));
  return { ...one, fields, source: { ...one.source, fields: [
    ...named.map((fieldId) => ({ editable: false, linkChoices: null, ...before.get(fieldId), fieldId, shown: true })), ...used.map((fieldId) => ({ fieldId, editable: false, shown: false, linkChoices: null })),
  ] } };
}
const plain = (text: string): string => text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
/** 2: called the same. 1: one name is part of the other. */
function likeness(need: { key: string; label: string }, name: string): number {
  const [own, wanted] = [plain(name), [plain(need.key), plain(need.label)]];
  if (wanted.includes(own)) return 2;
  return own.length > 2 && wanted.some((one) => one.length > 2 && (own.includes(one) || one.includes(own))) ? 1 : 0;
}
/** Fields for what the extension can't do without, and others only if they are called exactly that: what nobody needs isn't handed out by a guess. */
function guessedFields(need: TableNeed, table: Table): Record<string, FieldId[]> {
  const taken = new Set<string>();
  const found: Record<string, FieldId[]> = {};
  for (const one of need.fields.toSorted((a, b) => Number(a.optional) - Number(b.optional))) {
    const free = fittingFields(one, table).filter(({ id }) => !taken.has(id));
    const named = free.toSorted((a, b) => likeness(one, b.name) - likeness(one, a.name)).find(({ name }) => likeness(one, name) > (one.optional ? 1 : 0));
    const field = named ?? (one.optional ? undefined : free.find(({ id }) => id === table.primaryFieldId) ?? free[0]);
    if (field) { taken.add(field.id); found[one.key] = [field.id]; }
  }
  return found;
}
/** With another table nothing of the old settings fits, so it begins anew. */
export const sourceFor = (need: TableNeed, table: Table): Source => settledSource({
  key: need.key, fields: guessedFields(need, table), source: { tableId: table.id, filter: null, sort: [], fields: [], allowCreate: false, allowDelete: false, allowComments: false, detailPageId: null },
});
function guessedTable(need: TableNeed, base: { tables: readonly Table[] }): Table | undefined {
  const fitting = base.tables.filter((table) => need.fields.every((one) => one.optional || fittingFields(one, table).length > 0));
  return fitting.toSorted((a, b) => likeness(need, b.name) - likeness(need, a.name))[0];
}
/** A connection that somebody can start with. It only reads. */
export const suggestUse = (extensionId: Id<'extension'>, version: ExtensionUse['version'], { needs }: Pick<ExtensionManifest, 'needs'>, base: { tables: readonly Table[] }): ExtensionUse => ({
  extensionId, version, settings: {}, sources: needs.tables.flatMap((need) => { const table = guessedTable(need, base); return table ? [sourceFor(need, table)] : []; }),
});

export function withSource(use: ExtensionUse, key: string, next: Source | null): ExtensionUse {
  const at = use.sources.findIndex((one) => one.key === key);
  if (!next) return { ...use, sources: use.sources.filter((one) => one.key !== key) };
  const settled = settledSource(next);
  // In its place: on a page the place is part of every address.
  return { ...use, sources: at < 0 ? [...use.sources, settled] : use.sources.with(at, settled) };
}
export const withSetting = (use: ExtensionUse, key: string, value: ExtensionUse['settings'][string]): ExtensionUse => ({ ...use, settings: { ...use.settings, [key]: value } });
/** Takes a version and lets go of what it has no use for. What it needs in addition stays open: somebody has to decide that. */
export function withVersion(use: ExtensionUse, version: ExtensionUse['version'], { needs }: Pick<ExtensionManifest, 'needs'>): ExtensionUse {
  const settings = Object.fromEntries(Object.entries(use.settings).filter(([key, value]) => needs.settings.some((setting) => setting.key === key && fitsSetting(setting, value))));
  return { ...use, version, settings, sources: use.sources.flatMap((one) => {
    const need = needs.tables.find(({ key }) => key === one.key);
    if (!need) return [];
    const { source } = one;
    const mayWrite = need.may.includes('update') || need.may.includes('create');
    return [settledSource({ ...one, fields: Object.fromEntries(Object.entries(one.fields).filter(([key]) => need.fields.some((field) => field.key === key))), source: {
      ...source, allowCreate: source.allowCreate && need.may.includes('create'), allowDelete: source.allowDelete && need.may.includes('delete'),
      fields: mayWrite ? source.fields : source.fields.map((field) => ({ ...field, editable: false, linkChoices: null })),
    } })];
  }) };
}

/** What still has to be chosen before the extension can work. `null`: nothing. */
export function firstGap(use: ExtensionUse, { needs }: Pick<ExtensionManifest, 'needs'>, base: Pick<BaseDescription, 'tables'>): string | null {
  for (const need of needs.tables) {
    const one = use.sources.find(({ key }) => key === need.key);
    const table = base.tables.find(({ id }) => id === one?.source.tableId);
    if (!one || !table) return t('Choose a table for “{what}”.', { what: need.label });
    const missing = need.fields.find((field) => !field.optional && !(one.fields[field.key] ?? []).some((id) => table.fields.some((known) => known.id === id)));
    if (missing) return t('Choose a field for “{what}”.', { what: missing.label });
  }
  return null;
}
