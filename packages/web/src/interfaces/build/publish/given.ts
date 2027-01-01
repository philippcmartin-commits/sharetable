import { hasRecords, list, t } from '@toastable/shared';
import type { BaseDescription, Id, PageConfig, PageSummary } from '@toastable/shared';
import { conditionsIn } from '../../../table/viewConfig.ts';
import { usesOf } from '../draft/used.ts';
import type { Part } from '../draft/used.ts';

type FieldId = Id<'field'>;
type Base = Pick<BaseDescription, 'tables'>;
/** What a page hands out of one table, whatever right somebody has there. */
export interface Given {
  tableId: Id<'table'>; seen: FieldId[]; /** Not shown, but what it is used for says something about it. */ unseen: Map<FieldId, string>; editable: FieldId[];
  /** `some`: only those that fit conditions, at every place of the page. */ records: 'all' | 'some'; creates: boolean; deletes: boolean; comments: boolean;
  /** Link fields in which other records can be chosen. */ chosen: FieldId[]; /** Only sent in, nothing is read. */ asked: FieldId[]; /** Written by a form without asking. */ filledIn: FieldId[];
  /** What stands on them. Each starts an automation, with the rights of whoever published that. */ buttons: string[]; /** Those that open an address. */ addresses: string[];
  /** What each of the others writes. */ writing: { label: string; fieldIds: FieldId[] }[]; /** Those that delete the record. */ removing: string[];
  /** What a form shows beside the names in a link field. */ beside: { fieldId: FieldId; shows: FieldId }[];
}
export const partsIn = (config: PageConfig): Part[] => {
  if (config.type === 'list' || config.type === 'record') return [config];
  // For whoever looks at the page it is as if they saw the records themselves: what the extension gets, they can see.
  if (config.type === 'extension') return config.sources.map(({ source }) => ({ type: 'record', description: '', source, buttons: [] }));
  return config.type === 'dashboard' ? config.items.flatMap((item) => (hasRecords(item) ? [item] : [])) : [];
};
const add = <T>(all: T[], ...more: readonly T[]): void => { for (const one of more) if (!all.includes(one)) all.push(one); };

export function givenBy(config: PageConfig): Given[] {
  const found = new Map<Id<'table'>, Given>();
  const at = (tableId: Id<'table'>, records: Given['records']): Given => {
    const known = found.get(tableId) ?? { tableId, seen: [], unseen: new Map(), editable: [], records, creates: false, deletes: false, comments: false, chosen: [], asked: [], filledIn: [], buttons: [], addresses: [],
      writing: [], removing: [], beside: [] };
    found.set(tableId, known);
    return known;
  };
  for (const part of partsIn(config)) {
    const { source } = part;
    const isLimited = conditionsIn(source.filter).length > 0;
    const given = at(source.tableId, isLimited ? 'some' : 'all');
    if (!isLimited) given.records = 'all';
    // Also of a number: nothing draws its fields, but whoever asks the server for them gets them.
    const shown = source.fields.filter((field) => field.shown);
    add(given.seen, ...shown.map(({ fieldId }) => fieldId));
    add(given.editable, ...shown.filter(({ editable }) => editable).map(({ fieldId }) => fieldId));
    add(given.chosen, ...shown.filter(({ editable, linkChoices }) => editable && linkChoices).map(({ fieldId }) => fieldId));
    const { unseen } = usesOf(part);
    for (const [id, what] of unseen) if (!given.unseen.has(id)) given.unseen.set(id, what);
    given.creates ||= source.allowCreate; given.deletes ||= source.allowDelete; given.comments ||= source.allowComments;
    if (!('buttons' in part)) continue;
    add(given.buttons, ...part.buttons.filter(({ automationId }) => automationId).map(({ label }) => label));
    given.writing.push(...part.buttons.flatMap(({ label, set }) => (set ? [{ label, fieldIds: set.map(({ fieldId }) => fieldId) }] : [])));
    add(given.removing, ...part.buttons.filter(({ removes }) => removes).map(({ label }) => label));
    add(given.addresses, ...part.buttons.filter(({ address }) => address).map(({ label }) => label));
  }
  if (config.type === 'form') {
    const given = at(config.tableId, 'some');
    given.creates = true;
    add(given.asked, ...config.fields.filter(({ asked }) => asked).map(({ fieldId }) => fieldId));
    add(given.filledIn, ...config.fields.filter(({ asked }) => !asked).map(({ fieldId }) => fieldId));
    given.beside = config.fields.flatMap(({ asked, linkChoices, linkShows, fieldId }) => (asked && linkChoices && linkShows ? [{ fieldId, shows: linkShows }] : []));
    add(given.chosen, ...config.fields.filter(({ asked, linkChoices }) => asked && linkChoices).map(({ fieldId }) => fieldId));
  }
  for (const given of found.values()) for (const id of given.seen) given.unseen.delete(id);
  return [...found.values()];
}

const GONE = t('a deleted field');
export function namerIn(base: Base, tableId: Id<'table'>): (id: FieldId) => string {
  const fields = base.tables.find(({ id }) => id === tableId)?.fields;
  return (id) => fields?.find((field) => field.id === id)?.name ?? GONE;
}
/** What a form shows beside the names of the records of a link field. */
export function besideName(base: Base, tableId: Id<'table'>, linkId: FieldId, shows: FieldId): string {
  const link = base.tables.find(({ id }) => id === tableId)?.fields.find(({ id }) => id === linkId);
  return link?.type === 'link' ? namerIn(base, link.options.tableId)(shows) : GONE;
}
export const tableName = (base: Base, tableId: Id<'table'>): string => base.tables.find(({ id }) => id === tableId)?.name ?? t('A table that you can\'t open');

/** What that means for whoever reads the page, in short sentences. */
export function givenWords(given: Given, base: Base): string[] {
  const nameOf = namerIn(base, given.tableId);
  const names = (ids: readonly FieldId[]): string => list(ids.map(nameOf));
  const table = base.tables.find(({ id }) => id === given.tableId);
  const linkedTo = (ids: readonly FieldId[]): string[] => [...new Set(ids.flatMap((id) => {
    const field = table?.fields.find((one) => one.id === id);
    return field?.type === 'link' ? [tableName(base, field.options.tableId)] : [];
  }))];
  const isAll = given.records === 'all';
  const lines: string[] = [];
  if (given.asked.length > 0) lines.push(t('They can send in new records with {names}. They see none of the records that are there.', { names: names(given.asked) }));
  if (given.filledIn.length > 0) lines.push(t('The form fills in {names} by itself.', { names: names(given.filledIn) }));
  if (given.asked.length === 0 && given.filledIn.length === 0) {
    if (given.seen.length > 0) lines.push(t(isAll ? 'They see {names} of all records.' : 'They see {names} of the records that fit the conditions.', { names: names(given.seen) }));
    else lines.push(isAll ? t('They see numbers about all records, but no record itself.') : t('They see numbers about the records that fit the conditions, but no record itself.'));
  }
  for (const what of new Set(given.unseen.values())) {
    const ids = [...given.unseen].filter(([, use]) => use === what).map(([id]) => id);
    const values = { names: names(ids), what };
    lines.push(ids.length === 1 ? t('{names} isn\'t shown, but it is used for {what}. Somebody could find out something about it from that.', values)
      : t('{names} aren\'t shown, but they are used for {what}. Somebody could find out something about them from that.', values));
  }
  if (given.editable.length > 0) lines.push(t('They can change {names}.', { names: names(given.editable) }));
  const links = linkedTo(given.seen);
  if (links.length > 0) lines.push(t('They see the names of linked records in {tables}.', { tables: list(links) }));
  const choices = linkedTo(given.chosen);
  if (choices.length > 0) lines.push(t('They can find and choose the records of {tables} that this page offers.', { tables: list(choices) }));
  for (const { fieldId, shows } of given.beside) lines.push(t('In {name}, they also read “{other}” beside the names.', { name: nameOf(fieldId), other: besideName(base, given.tableId, fieldId, shows) }));
  const may = [given.creates && given.asked.length === 0 && t('add records'), given.deletes && t('delete records'), given.comments && t('read and write comments')].filter((one) => one !== false);
  if (may.length > 0) lines.push(t('They can {rights}.', { rights: list(may) }));
  const { buttons, addresses, writing, removing } = given;
  const quoted = (all: readonly string[]) => ({ labels: list(all.map((label) => t('“{name}”', { name: label }))) });
  const labels = quoted(buttons);
  if (buttons.length > 0) lines.push(buttons.length === 1 ? t('They can press {labels}. It starts an automation with the record.', labels) : t('They can press {labels}. Each starts an automation with the record.', labels));
  for (const { label, fieldIds } of writing) lines.push(t('They can press “{name}”. It writes what is set here into {fields}, also if they can\'t change that otherwise.', { name: label, fields: names(fieldIds) }));
  if (removing.length > 0) lines.push(t('They can delete the record with {labels}, if their role allows that.', quoted(removing)));
  if (addresses.length > 0) lines.push(t('With {labels} they open an address that is worked out for each record. They can read it.', quoted(addresses)));
  return lines;
}
/** Whether somebody could change something at all. What the page allows still needs a role that allows it. */
export const givesChanges = (config: PageConfig): boolean => 
  givenBy(config).some(({ editable, creates, deletes, comments, buttons, writing, removing }) => editable.length + buttons.length + writing.length + removing.length > 0 || creates || deletes || comments);
/** An overview hands out no records. */
export function overviewWords({ text, pageIds }: Extract<PageConfig, { type: 'overview' }>, others: readonly PageSummary[]): string[] {
  const open = others.filter(({ id, building }) => pageIds.includes(id) && building?.isPublished !== false).map(({ name }) => name);
  return [...(text.trim() ? [t('They see the text of the page.')] : []), ...(open.length > 0 ? [t('It leads them to {pages}.', { pages: list(open) })] : [])];
}
/** Pages that this one leads to and that readers can't open yet. */
export function closedPages(config: PageConfig, others: readonly PageSummary[]): PageSummary[] {
  const led = config.type === 'dashboard' ? config.items.map((item) => (item.kind === 'button' ? item.pageId : null)) : [];
  const ids = config.type === 'overview' ? config.pageIds : [...led, ...partsIn(config).flatMap((part) => [part.source.detailPageId, ...('buttons' in part ? part.buttons.map(({ pageId }) => pageId ?? null) : [])])];
  return others.filter(({ id, building }) => ids.includes(id) && building?.isPublished === false);
}
