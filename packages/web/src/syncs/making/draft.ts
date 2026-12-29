import { asksForZone, NAMING_TYPES, t } from '@toastable/shared';
import type { ChangeSync, CreateSync, FilterGroup, Id, SyncHow, SyncOffer, SyncOfferLink, SyncView, TableDescription } from '@toastable/shared';
import { choicesFor, FIRST_PICKS, picksOf } from './zonePicks.ts';
import type { ZonePicks } from './zonePicks.ts';

type FieldId = Id<'field'>;
/** What somebody has chosen so far. Which fields go back is kept while "one way" is chosen, so that trying it out loses nothing. */
export interface SyncDraft {
  chosen: ReadonlySet<FieldId>; goingBack: ReadonlySet<FieldId>;
  /** null: nobody has said it yet, and it can't be guessed. */ which: 'all' | 'some' | null; conditions: FilterGroup | null;
  isBothWays: boolean; mayCreate: boolean; mayDelete: boolean; mayAddOptions: boolean;
  picks: ZonePicks;
}
/** A field of the source, with what this person may do with it. */
export interface Offered { id: FieldId; name: string; how: SyncHow | null; type: SyncOffer['fields'][number]['type']; mayTake: boolean; /** By its kind. */ canGoBack: boolean; mayGoBack: boolean; isSelect: boolean;
  /** A rule in the source hides it, or something it shows, from somebody. */ isLimited: boolean; /** Where a link leads. */ link: SyncOfferLink | null;
  /** It shows times and names no zone, while the clocks of the two bases differ. */ zone: { /** This person may write one into the source. */ mayWrite: boolean } | null }

/** In the order of the table. `known`: the way that fields have already which are synced. */
export function offeredFields(table: TableDescription, offer: SyncOffer, known: SyncView['fields'] = []): Offered[] {
  const offered = new Map(offer.fields.map((field) => [field.fieldId, field]));
  const mayWrite = offer.missingFor.mayAddOptions.length === 0;
  return table.fields.flatMap((own) => {
    const { id, name, type } = own;
    const field = offered.get(id);
    if (!field) return [];
    const now = known.find(({ sourceFieldId }) => sourceFieldId === id);
    return [{ id, name, how: now?.how ?? field.how, type: field.type, mayTake: field.how !== null && !field.missing.includes('sourceFields'), canGoBack: field.mayGoBack, mayGoBack: field.mayGoBack && !field.missing.includes('sourceEdit'),
      isSelect: type === 'singleSelect' || type === 'multiSelect', isLimited: field.isLimited, link: field.link ?? null,
      zone: offer.zones && asksForZone(own, offer.zones.source, offer.zones.copy) ? { mayWrite } : null }];
  });
}
/** The field that names the records of the copy: the one that does it in the source, or else the first one that has a text of its own. null: none is chosen. */
export function namingField(fields: readonly Offered[], chosen: ReadonlySet<FieldId>, primaryFieldId: FieldId | null): Offered | null {
  const able = fields.filter(({ id, type }) => chosen.has(id) && type !== null && NAMING_TYPES.has(type));
  return able.find(({ id }) => id === primaryFieldId) ?? able[0] ?? null;
}
/** Only what names the records is chosen for the person. Everything else could be confidential, so it takes a click. */
export function newDraft(fields: readonly Offered[], primaryFieldId: FieldId | null): SyncDraft {
  const first = fields.find(({ id, mayTake }) => id === primaryFieldId && mayTake);
  return { chosen: new Set(first ? [first.id] : []), goingBack: new Set(), which: 'all', conditions: null, isBothWays: false, mayCreate: false, mayDelete: false, mayAddOptions: false, picks: FIRST_PICKS };
}
/** Fields that are gone for everybody are not in it: the sync lets go of them when it is changed. */
export function draftOf(sync: SyncView): SyncDraft {
  const own = sync.fields.flatMap(({ sourceFieldId, goesBack }) => (sourceFieldId ? [{ id: sourceFieldId, goesBack }] : []));
  const { mayCreate, mayDelete, mayAddOptions, conditions, hasHiddenConditions } = sync;
  const goingBack = new Set(own.filter(({ goesBack }) => goesBack).map(({ id }) => id));
  return { chosen: new Set(own.map(({ id }) => id)), goingBack, which: hasHiddenConditions ? null : conditions ? 'some' : 'all', conditions, isBothWays: goingBack.size > 0 || mayCreate || mayDelete,
    mayCreate, mayDelete, mayAddOptions, picks: picksOf(sync.fields) };
}
/** Chosen fields whose times need somebody to say in which zone they are shown. */
export const zoned = (fields: readonly Offered[], draft: SyncDraft): Offered[] => fields.filter(({ id, zone }) => zone !== null && draft.chosen.has(id));
export function withChosen(draft: SyncDraft, field: Offered, isChosen: boolean): SyncDraft {
  const [chosen, goingBack] = [new Set(draft.chosen), new Set(draft.goingBack)];
  if (isChosen) chosen.add(field.id); else { chosen.delete(field.id); goingBack.delete(field.id); }
  // Whoever adds a field to one that goes both ways expects the same of it.
  if (isChosen && draft.isBothWays && field.mayGoBack) goingBack.add(field.id);
  return { ...draft, chosen, goingBack };
}
export function withGoingBack(draft: SyncDraft, id: FieldId, goesBack: boolean): SyncDraft {
  const goingBack = new Set(draft.goingBack);
  if (goesBack) goingBack.add(id); else goingBack.delete(id);
  return { ...draft, goingBack };
}
/** The first time every field that can go back does. */
export function withWays(draft: SyncDraft, fields: readonly Offered[], isBothWays: boolean): SyncDraft {
  const isFirst = isBothWays && !fields.some(({ id }) => draft.goingBack.has(id));
  return { ...draft, isBothWays, ...(isFirst ? { goingBack: new Set(fields.filter(({ id, mayGoBack }) => mayGoBack && draft.chosen.has(id)).map(({ id }) => id)) } : {}) };
}
/** Options can only come back with a field that does. */
export const canAddOptions = (draft: SyncDraft, fields: readonly Offered[]): boolean => draft.isBothWays && fields.some(({ id, isSelect }) => isSelect && draft.goingBack.has(id));

type DraftStep = 'fields' | 'records' | 'ways';
/** What still has to be chosen, or null. Half-written conditions tell it themselves. */
export function problemAt(step: DraftStep, draft: SyncDraft, fields: readonly Offered[], primaryFieldId: FieldId | null): string | null {
  switch (step) {
    case 'fields':
      if (draft.chosen.size === 0) return t('Choose at least one field.');
      return namingField(fields, draft.chosen, primaryFieldId) ? null : t('Choose a field that can name the records, such as a text or a number.');
    case 'records':
      if (draft.which === null) return t('Choose which records come along.');
      return draft.which === 'some' && draft.conditions === null ? t('Add a condition, or choose all records.') : null;
    case 'ways': {
      const isEmpty = draft.isBothWays && draft.goingBack.size === 0 && !draft.mayCreate && !draft.mayDelete;
      return isEmpty ? t('Choose what goes back, or let it go one way.') : null;
    }
  }
}
/** As the server takes it. What goes back only counts while "both ways" is chosen, and for a field that can: a link that is only names again can't. */
export function wishFrom(draft: SyncDraft, fields: readonly Offered[]): Omit<CreateSync, 'sourceTableId' | 'name' | 'along'> {
  const { chosen, goingBack, isBothWays, which, conditions, mayCreate, mayDelete, mayAddOptions } = draft;
  return {
    fields: fields.filter(({ id }) => chosen.has(id)).map(({ id, canGoBack }) => ({ fieldId: id, goesBack: isBothWays && canGoBack && goingBack.has(id) })), conditions: which === 'some' ? conditions : null,
    mayCreate: isBothWays && mayCreate, mayDelete: isBothWays && mayDelete, mayAddOptions: mayAddOptions && canAddOptions(draft, fields),
    zones: zoned(fields, draft).flatMap(({ id, zone }) => choicesFor([id], draft.picks, zone?.mayWrite === true)),
  };
}
/** Only what differs, so that nobody undoes what somebody else has changed meanwhile. null: nothing does. */
export function changesFrom(before: SyncDraft, after: SyncDraft, fields: readonly Offered[]): ChangeSync | null {
  const [old, now] = [wishFrom(before, fields), wishFrom(after, fields)];
  const isOther = (key: keyof typeof now): boolean => JSON.stringify(old[key]) !== JSON.stringify(now[key]) || (key === 'conditions' && before.which === null);
  // Once saved, what the window has shown is an answer, also if nobody touched it.
  const zones = now.zones.filter(({ fieldId, timeZone, inSource }) => inSource || !before.picks.zones.has(fieldId) || (before.picks.zones.get(fieldId) ?? 'source') !== timeZone);
  const changes = Object.fromEntries((Object.keys(now) as (keyof typeof now)[]).filter((key) => key !== 'zones' && isOther(key)).map((key) => [key, now[key]])) as ChangeSync;
  if (zones.length > 0) changes.zones = zones;
  return Object.keys(changes).length > 0 ? changes : null;
}
