import { t } from '@toastable/shared';
import type { FieldType, HistoryChange, HistoryEntry, ReadCell } from '@toastable/shared';

/** `field`: the name of the only one that changed. */
const DONE: Readonly<Record<HistoryEntry['kind'], (field: string | undefined) => string>> = {
  recordCreated: () => t('created this record'), recordDeleted: () => t('moved this record to the trash'), recordRestored: () => t('brought this record back'),
  recordUpdated: (field) => (field === undefined ? t('changed|several fields') : t('changed {field}', { field })),
};
const VIA: Readonly<Record<HistoryEntry['via'], string>> = { app: '', api: t('through the API'), ai: t('through an AI'), form: t('through a form'), link: '',
  import: t('in an import'), automation: t('by an automation'), sync: t('through the sync'), system: '' };
const NOBODY: Readonly<Record<HistoryEntry['via'], string>> = { app: t('Someone'), api: t('The API'), ai: t('An AI'), form: t('A form'), link: t('Someone'),
  import: t('An import'), automation: t('An automation'), sync: t('A sync'), system: 'Toastable' };

/** Every change says what caused it, also when no person did. `field`: the name of the only one that changed. */
export function entryText({ kind, by, via, tokenName, viewLink }: Pick<HistoryEntry, 'kind' | 'by' | 'via' | 'tokenName' | 'viewLink'>, field?: string): { who: string; what: string } {
  const done = DONE[kind](field);
  if (!by) return { who: viewLink === undefined ? NOBODY[via] : t('Somebody with the link “{link}”', { link: viewLink }), what: done };
  const what = VIA[via] === '' ? done : t('{done} {how}', { done, how: VIA[via] });
  return { who: by.name, what: tokenName === undefined ? what : t('{what} (token “{token}”)', { what, token: tokenName }) };
}

/** They change with every entry, and the entry already says who and when. */
export const SELF_EVIDENT: ReadonlySet<FieldType> = new Set(['createdTime', 'createdBy', 'modifiedTime', 'modifiedBy']);
const isListed = (value: ReadCell): value is Extract<ReadCell, { id: string }[]> => value === null || (Array.isArray(value) && value.every((one) => typeof one === 'object' && one !== null && 'id' in one));
/** For lists of files, options and people only what came and what went. Everything else has a value before and one after. */
export function cameAndWent(change: HistoryChange): HistoryChange {
  if (!('from' in change) || (change.from === null && change.to === null) || !isListed(change.from) || !isListed(change.to)) return change;
  const [before, after] = [change.from ?? [], change.to ?? []] as [{ id: string }[], { id: string }[]];
  const without = (some: { id: string }[], others: { id: string }[]) => some.filter(({ id }) => !others.some((one) => one.id === id)) as never;
  return { added: without(after, before), removed: without(before, after) };
}
