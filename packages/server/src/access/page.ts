import { asField, sourcesIn } from '@toastable/shared';
import type { Door, FilterGroup, Id, PageButton, PageConfig, PageSource as StoredSource, TableAccess } from '@toastable/shared';
import { rightsAt } from './decide.ts';
import type { Rights } from './decide.ts';
import type { Reader } from './reader.ts';
import type { Who } from './who.ts';

export type PageDoor = Extract<Door, { via: 'page' }>;
/** A button that changes a record or deletes it. `place`: where its condition stands among those of the fields. */
interface Act { place: Id<'field'>; writes: readonly Id<'field'>[]; deletes: boolean }
/** One table as one part of a page uses it. */
interface PageSource {
  tableId: Id<'table'>;
  /** shown: the value may be sent. Not shown: only the page itself may sort, group and measure by it. */
  fields: ReadonlyMap<Id<'field'>, { shown: boolean; editable: boolean; /** Records a link field offers. null: none. Missing: whoever saves decides, as in a form. */ choices?: FilterGroup | null }>;
  filter: FilterGroup | null; sort: StoredSource['sort'];
  read: boolean; create: boolean; delete: boolean; comment: boolean;
  /** Conditions for showing a field. */ showing: { fieldId: Id<'field'>; filter: FilterGroup }[];
  /** That open an address. */ buttons: NonNullable<TableAccess['doorButtons']>;
  /** What the other buttons do with a record. */ acts: readonly Act[];
}
export interface OpenPage { baseId: Id<'base'>; rights: Rights; draft: boolean; sources: readonly PageSource[]; /** For strangers with a link. Its code is made for people with a role. */ isExtension: boolean }

/** null: the page is out of reach. That includes a page nobody published and a configuration that can't be read. */
export function openPage(reader: Reader, who: Who, door: PageDoor): OpenPage | null {
  const page = reader.page(door.pageId);
  if (!page || page.inTrash) return null;
  const scope = { level: 'interface', id: page.interfaceId } as const;
  const baseId = reader.livePlace(scope)?.baseId;
  const rights = rightsAt(reader, who, scope);
  if (!baseId || !rights?.has('record.read') || (door.draft && !rights.has('interface.edit'))) return null;
  const config = reader.config(door.pageId, door.draft);
  if (config && who.link && !who.link.opens(door.pageId, config.type)) return null;
  return config && { baseId, rights, draft: door.draft, sources: sourcesOf(config, door.item), isExtension: config.type === 'extension' };
}

/** What all published pages of an interface use, or this one of them, whoever asks. */
export const publishedSources = (reader: Reader, interfaceId: Id<'interface'>, only?: Id<'page'>): PageSource[] =>
  reader.store.publishedPages(interfaceId).filter((id) => only === undefined || id === only).flatMap((id) => { const config = reader.config(id, false); return config ? sourcesOf(config, undefined) : []; });

function sourcesOf(config: PageConfig, item: number | undefined): PageSource[] {
  if (config.type === 'dashboard' || config.type === 'extension') {
    return sourcesIn(config).filter((one) => item === undefined || one.item === item).map(({ source }) => ofRecords(source));
  }
  if (item !== undefined) return [];
  if (config.type === 'list' || config.type === 'record') return [withButtons(ofRecords(config.source), config.buttons)];
  if (config.type === 'form') {
    // A form takes a new record in. It never shows an existing one.
    const fields = new Map(config.fields.map((field) => [field.fieldId, { shown: field.asked, editable: field.asked }] as const));
    return [{ tableId: config.tableId, fields, filter: null, sort: [], read: false, create: true, delete: false, comment: false, showing: [], buttons: [], acts: NO_ACTS }];
  }
  return [];
}

const NO_ACTS: PageSource['acts'] = [];
/** The condition of a button stands beside those of the fields, and each record says whether it is there. */
const withButtons = (source: PageSource, buttons: readonly PageButton[]): PageSource => ({
  ...source, buttons: buttons.flatMap(({ id, address }) => (address ? [{ id, ...address }] : [])),
  acts: buttons.flatMap(({ id, set, removes = false }) => (set || removes ? [{ place: asField(id), writes: (set ?? []).map(({ fieldId }) => fieldId), deletes: removes }] : [])),
  showing: [...source.showing, ...buttons.flatMap(({ id, showIf }) => (showIf ? [{ fieldId: asField(id), filter: showIf }] : []))],
});

function ofRecords(source: StoredSource): PageSource {
  return {
    tableId: source.tableId, filter: source.filter, sort: source.sort, read: true, create: source.allowCreate, delete: source.allowDelete, comment: source.allowComments, buttons: [], acts: NO_ACTS,
    showing: source.fields.flatMap(({ fieldId, shown, showIf }) => (showIf && shown ? [{ fieldId, filter: showIf }] : [])),
    fields: new Map(source.fields.map((field) => [field.fieldId, { shown: field.shown, editable: field.editable, choices: field.linkChoices }] as const)),
  };
}

const offeredByAll = (choices: readonly (FilterGroup | null)[]): FilterGroup | null =>
  (choices.every((one) => one !== null) ? { match: 'all', items: [...choices] } : null);

/**
 * Several parts of a page that use the same table, seen as one: only what every part allows, and all their filters together.
 * Adding them up instead would show the fields of one part for the records of another. With `Door.item` there is one part only.
 */
export function combined(sources: readonly PageSource[]): PageSource | null {
  const [first, ...others] = sources;
  if (!first) return null;
  if (others.length === 0) return first;
  const every = (test: (source: PageSource) => boolean): boolean => sources.every(test);
  const fields = new Map([...first.fields.keys()].filter((id) => every((source) => source.fields.has(id))).map((id) => [id, {
    shown: every((source) => source.fields.get(id)?.shown === true), editable: every((source) => source.fields.get(id)?.editable === true),
    choices: offeredByAll(sources.map((source) => source.fields.get(id)?.choices ?? null)),
  }] as const));
  const filters = sources.flatMap((source) => (source.filter && source.filter.items.length > 0 ? [source.filter] : []));
  return {
    tableId: first.tableId, fields, filter: filters.length > 1 ? { match: 'all', items: filters } : filters[0] ?? null,
    // Each part has an order of its own, and there is none that all of them share.
    sort: [], buttons: [], acts: NO_ACTS,
    // What one part hides must not come through the door of all of them.
    showing: sources.flatMap((source) => source.showing),
    read: every((source) => source.read), create: every((source) => source.create), delete: every((source) => source.delete), comment: every((source) => source.comment),
  };
}
