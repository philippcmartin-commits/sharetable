import type { BaseDescription, ExtensionManifest, ExtensionUse, Id } from '@sharetable/shared';
import { isWritable } from '../../../fields/fieldTypes.ts';
import { sourceFor, suggestUse, withVersion } from '../../choosing/chosen.ts';
import type { Source, TableNeed } from '../../choosing/chosen.ts';
import type { AllHeld } from '../../frame/held.ts';

type Base = Pick<BaseDescription, 'tables'>;
/** Everything that it asks for. Whether it really may is one switch above the preview. */
export function allowAll(need: TableNeed, one: Source, base: Base): Source {
  const fields = base.tables.find(({ id }) => id === one.source.tableId)?.fields ?? [];
  const writes = need.may.includes('update') || need.may.includes('create');
  return { ...one, source: { ...one.source, allowCreate: need.may.includes('create'), allowDelete: need.may.includes('delete'), fields: one.source.fields.map((shown) => {
    const field = fields.find(({ id }) => id === shown.fieldId);
    const editable = writes && shown.shown && field !== undefined && isWritable(field);
    return { ...shown, editable, linkChoices: editable && field.type === 'link' ? { match: 'all', items: [] } : null };
  }) } };
}
/** What the author has chosen before, as far as it still fits, and a guess for the rest. */
export function previewUse(before: ExtensionUse | null, extensionId: Id<'extension'>, manifest: ExtensionManifest, base: Base): ExtensionUse {
  const guess = suggestUse(extensionId, 1, manifest, base);
  const kept = before && withVersion(before, 1, manifest);
  return { ...guess, settings: kept?.settings ?? {}, sources: manifest.needs.tables.flatMap((need) => {
    const old = kept?.sources.find(({ key }) => key === need.key);
    const table = base.tables.find(({ id }) => id === old?.source.tableId);
    if (!old || !table) return guess.sources.filter(({ key }) => key === need.key).map((one) => allowAll(need, one, base));
    const known = Object.fromEntries(Object.entries(old.fields).map(([key, ids]) => [key, ids.filter((id) => table.fields.some((field) => field.id === id))]).filter(([, ids]) => (ids ?? []).length > 0)) as Source['fields'];
    const fields = { ...sourceFor(need, table).fields, ...known };
    const listed = new Set(Object.values(fields).flat());
    return [allowAll(need, { ...old, fields, source: { ...old.source, fields: [...old.source.fields, ...[...listed].filter((id) => !old.source.fields.some(({ fieldId }) => fieldId === id)).map((fieldId) => (
      { fieldId, editable: false, shown: true, linkChoices: null }))] } }, base)];
  }) };
}
/** As a person sees it who may change nothing. */
export const onlyReading = (held: AllHeld): AllHeld => Object.fromEntries(Object.entries(held).map(([key, one]) => [key, { ...one, editable: new Set<string>(), may: [] }]));

interface Kept { baseId: Id<'base'>; use: ExtensionUse | null }
const keyOf = (extensionId: string): string => `extension preview ${extensionId}`; // no text
/** Only this browser knows with which tables somebody tries an extension. */
export function keptPreview(extensionId: string): Kept | null { try { return JSON.parse(localStorage.getItem(keyOf(extensionId)) ?? 'null') as Kept | null; } catch { return null; } }
export function keepPreview(extensionId: string, kept: Kept): void { try { localStorage.setItem(keyOf(extensionId), JSON.stringify(kept)); } catch { /* Then it is guessed again the next time. */ } }
