import type { Id, SyncView, SyncZoneChoice } from '@toastable/shared';

/** What somebody chose for times whose source names no zone. */
export interface ZonePicks { /** By field of the source. null, or not in it: that of the base there. */ zones: ReadonlyMap<Id<'field'>, string | null>; inSource: boolean }
export const FIRST_PICKS: ZonePicks = { zones: new Map(), inSource: true };
/** Where somebody has answered already, nothing goes into the source unless they ask for it now. */
export function picksOf(fields: SyncView['fields']): ZonePicks {
  const answered = fields.flatMap(({ sourceFieldId, zone }) => (sourceFieldId && zone ? [[sourceFieldId, zone === 'source' ? null : zone] as const] : []));
  return { zones: new Map(answered), inSource: answered.length === 0 };
}
export const choicesFor = (ids: readonly Id<'field'>[], { zones, inSource }: ZonePicks, mayWrite: boolean): SyncZoneChoice[] =>
  ids.map((fieldId) => ({ fieldId, timeZone: zones.get(fieldId) ?? 'source', inSource: inSource && mayWrite }));
