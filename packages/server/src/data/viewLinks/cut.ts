import { isId, rowsOf, t } from '@toastable/shared';
import type { ApiRecord, DashboardItem, Field, FieldDescription, Id, PageConfig, PagePart, PageSource, PageView, ReadCell, SharedPage, SharedRow } from '@toastable/shared';

/*
 * Whether something can be changed here comes from the gate, in the settings and the fields that `readPage` answers with. Nothing of that is decided here.
 * It takes out what a page tells people with a role on the interface and a stranger doesn't need: how a value is worked out, what a page filters by, which
 * choices exist that no record here has, IDs of what is elsewhere, and how many records there have ever been.
 */
type OptionIds = ReadonlyMap<Id<'field'>, ReadonlySet<string>>;
/** `isLinked`: the page can be opened by this link. `used`: for each place of the page, the options that records on it have. */
interface Cutting { isLinked(pageId: Id<'page'>): boolean; used: ReadonlyMap<number | null, OptionIds> }

export function cutPage({ baseId: _baseId, interfaceId: _interfaceId, ...page }: PageView, { isLinked, used }: Cutting): SharedPage {
  // Strangers click nothing, and a button that does nothing is worse than none.
  const buttons = new Set(page.parts.flatMap(({ table }) => table.fields.filter(({ type }) => type === 'button').map(({ id }) => id)));
  // Whoever made the page isn't somebody that a stranger could ask.
  const problems = page.problems.map(({ path }) => ({ path, message: t('This can\'t be shown here') }));
  return { ...page, problems, config: cutConfig(page.config, isLinked, buttons), parts: page.parts.map((part) => cutPart(part, used.get(part.item) ?? new Map())) };
}
function cutConfig(config: PageConfig, isLinked: Cutting['isLinked'], buttons: ReadonlySet<Id<'field'>>): PageConfig {
  const cut = ({ rows, ...source }: PageSource): PageSource => ({
    // Each record says by itself what a condition hides. Which conditions there are is nobody's business here.
    ...source, ...rowsOf({ rows }, (id) => !buttons.has(id)), filter: null, fields: source.fields.filter(({ fieldId }) => !buttons.has(fieldId)).map(({ showIf: _showIf, ...field }) => field),
    allowComments: false, detailPageId: source.detailPageId && isLinked(source.detailPageId) ? source.detailPageId : null,
  });
  switch (config.type) {
    case 'overview': return { ...config, pageIds: config.pageIds.filter(isLinked) };
    case 'form': return { ...config, fields: [] };
    case 'record': case 'list': return { ...config, source: cut(config.source), buttons: [] };
    case 'dashboard': return { ...config, items: config.items.map((item) => (item.kind === 'button' ? cutLeading(item, isLinked) : item.kind === 'text' ? item : { ...item, source: cut(item.source) })) };
    case 'extension': return { ...config, sources: config.sources.map((one) => ({ ...one, source: cut(one.source) })) };
  }
}
/** An address is for everybody. A page has to be open by the same link. */
const cutLeading = (item: Extract<DashboardItem, { kind: 'button' }>, isLinked: Cutting['isLinked']): DashboardItem =>
  (item.pageId === null || isLinked(item.pageId) ? item : { kind: 'text', title: '', width: item.width, height: item.height, text: '' });
const cutPart = ({ item, table }: PagePart, used: OptionIds): PagePart => ({
  item, unseen: [], table: {
    ...table, name: '', description: '', views: [], fields: table.fields.filter(({ type }) => type !== 'button').map(({ incomplete: _incomplete, default: _default, shows, ...field }): FieldDescription => {
      // Whoever can choose one has to see them all.
      const ids = field.access === 'editable' ? null : used.get(field.id) ?? new Set<string>();
      // The revision is a fingerprint of the settings, also of those that are left out here.
      return { ...cutField(field, ids), revision: '', ...(shows ? { shows: { ...cutField(shows, ids), name: '' } } : {}) } as FieldDescription;
    }),
  },
});
function cutField<F extends Field>(field: F, used: ReadonlySet<string> | null): F {
  const { type, options } = field as Field;
  const next = (changed: object): F => ({ ...field, description: '', options: { ...options, ...changed } });
  switch (type) {
    case 'singleSelect': case 'multiSelect': return next({ options: (options as Extract<Field, { type: 'singleSelect' }>['options']).options.filter(({ id }) => used?.has(id) !== false) });
    case 'formula': return next({ formula: '' });
    case 'rollup': return next({ formula: '', filter: null });
    case 'lookup': case 'count': return next({ filter: null });
    case 'link': return next({ reverseFieldId: null });
    case 'modifiedTime': case 'modifiedBy': return next({ watchedFieldIds: null });
    default: return next({});
  }
}

type FileAddress = (place: { recordId: Id<'record'>; fieldId: Id<'field'>; attachmentId: Id<'attachment'> }) => string;
/** `version`: in place of the revision, where it can be changed. Numbers and times of making tell how many records there are that this page doesn't show, and a revision that somebody changed a field that it doesn't show. */
export function cutRecord(record: ApiRecord, addressOf: FileAddress, version?: string): SharedRow {
  const cells = (Object.entries(record.fields) as [Id<'field'>, ReadCell][]).map(([fieldId, cell]) => [fieldId, withAddresses(cell, (attachmentId) => addressOf({ recordId: record.id as Id<'record'>, fieldId, attachmentId }))] as const);
  return { ...record, number: 0, revision: 0, createdAt: '', fields: Object.fromEntries(cells), ...(version === undefined ? {} : { version }) };
}
/** Also files inside of a lookup. */
function withAddresses(value: unknown, addressOf: (id: Id<'attachment'>) => string): ReadCell {
  if (Array.isArray(value)) return value.map((one) => withAddresses(one, addressOf)) as ReadCell;
  if (typeof value !== 'object' || value === null) return value as ReadCell;
  if ('url' in value && 'id' in value && isId('attachment', value.id)) return { ...value, url: addressOf(value.id) } as unknown as ReadCell;
  return ('value' in value ? { ...value, value: withAddresses(value.value, addressOf) } : value) as ReadCell;
}
