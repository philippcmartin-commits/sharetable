import { t } from '@toastable/shared';
import type { Id, SharedField, SharedTable, ViewLinkPreview } from '@toastable/shared';
import type { Gate } from '../gate.ts';
import type { PageRequest } from '../pages/building.ts';
import { schemaOf } from '../pages/building.ts';
import { readPage } from '../pages/describe.ts';
import type { BaseSchema } from '../memory/schema.ts';
import { isReadable, sourcesOf } from '../structure/reach.ts';
import { versionsOf } from './links.ts';
import type { SharablePage, Trial } from './links.ts';
import { requestOf } from './open.ts';
import { namedBy, readIn, tablesOf, workedOutFrom } from './readable.ts';
import type { LinkContext } from './open.ts';
import { hasRulesForSome } from './rows.ts';

/** Through the trial itself, so that nothing is said here that the link then does otherwise. */
export function describeTrial(context: LinkContext, { request, pages, link }: Trial): Omit<ViewLinkPreview, 'secret'> {
  const pageIds = pages.map(({ page }) => page.id);
  const stranger = requestOf(context, { kind: 'viewLink', viewLinkId: link.id, interfaceId: link.interfaceId, pageIds, from: '' }, request.baseId);
  return { ...describeShared(stranger, request, link.interfaceId, pages), versions: versionsOf(request, pages, link.mayChange) };
}

interface Shown {
  pages: Set<string>; fields: Map<Id<'field'>, SharedField>; used: Set<Id<'field'>>; names: Set<Id<'table'>>; workedOut: Set<Id<'table'>>;
  /** Asked for rules, the same as when the link is made. */ behind: Set<Id<'table'>>; /** What can be written into. */ written: Set<string>; create: boolean; delete: boolean;
}

/**
 * In words what everybody with the link can read. `stranger` looks through the link, `person` is whoever is about to make it: a field or a table that
 * they can't see is counted, but not named to them.
 */
function describeShared(stranger: PageRequest, person: PageRequest, interfaceId: Id<'interface'>, pages: readonly SharablePage[]): Omit<ViewLinkPreview, 'secret' | 'versions'> {
  const schema = schemaOf(person);
  const tables = new Map<Id<'table'>, Shown>();
  const extensions: ViewLinkPreview['extensions'] = [];
  for (const { page: { id: pageId }, config } of pages) {
    const { name, parts, extension } = readPage(stranger, { interfaceId, pageId });
    if (extension) extensions.push({ page: name, name: extension.name });
    for (const place of readIn(config)) {
      const { item, tableId, fieldIds, usedIds } = place;
      const shown = tables.get(tableId) ?? { pages: new Set(), fields: new Map(), used: new Set(), names: new Set(), workedOut: new Set(), behind: new Set(), written: new Set(), create: false, delete: false };
      tables.set(tableId, shown);
      shown.pages.add(name);
      const table = parts.find((part) => part.item === item)?.table;
      const seen = new Set(table?.fields.map(({ id }) => id));
      for (const field of table?.fields ?? []) if (field.access === 'editable') shown.written.add(nameOfField(person.gate, schema, field.id));
      shown.create ||= table?.permissions.includes('record.create') === true;
      shown.delete ||= table?.permissions.includes('record.delete') === true;
      // A rule for everyone can hide a field that the page shows, or that a number is made of.
      for (const id of fieldIds) if (seen.has(id)) addField(shown, schema, person, seen, id);
      for (const id of usedIds) shown.used.add(id);
      for (const one of tablesOf(schema, place)) shown.behind.add(one);
    }
  }
  const nameOf = (id: Id<'table'>): string => (person.gate.table(id).permissions.has('record.read') ? schema.tables.get(id)?.name : undefined) ?? t('a table you cannot open');
  const fieldName = (id: Id<'field'>): string => nameOfField(person.gate, schema, id);
  return { extensions, tables: [...tables].map(([id, { pages, fields, used, names, workedOut, behind, written, ...may }]): SharedTable => ({
    name: nameOf(id), changes: { fields: [...written], create: may.create, delete: may.delete }, pages: [...pages], fields: [...fields.values()], names: [...names].map(nameOf), workedOutFrom: [...workedOut].map(nameOf),
    hasOtherRules: hasRulesForSome(person.store.db, [...behind]), used: [...new Set([...used].filter((one) => !fields.has(one) && schema.fields.has(one)).map(fieldName))],
  })) };
}
const nameOfField = (gate: Gate, schema: BaseSchema, id: Id<'field'>): string => (isReadable(gate, schema, id) ? schema.fields.get(id)?.name : undefined) ?? t('a field you cannot see');
function addField({ fields, names, workedOut }: Shown, schema: BaseSchema, { gate }: PageRequest, onPage: ReadonlySet<Id<'field'>>, id: Id<'field'>): void {
  const field = schema.fields.get(id);
  if (!field || field.type === 'button') return;
  const { fields: from, tables } = sourcesOf(schema, field);
  for (const one of namedBy(schema, id)) names.add(one);
  for (const one of workedOutFrom(schema, id)) workedOut.add(one);
  const hidden = [...from].filter((one) => !onPage.has(one) && schema.fields.has(one));
  const known = hidden.filter((one) => isReadable(gate, schema, one)).map((one) => schema.fields.get(one)?.name ?? '');
  const drawsOn = [...known, ...(known.length < hidden.length ? [t('a field you cannot see')] : []), ...[...tables].flatMap((one) => (gate.table(one).permissions.has('record.read') ? schema.tables.get(one)?.name ?? [] : []))];
  // It moves with every change, also of what isn't there to be read.
  if (field.type === 'modifiedTime' || field.type === 'modifiedBy') drawsOn.push(t('changes of fields that are not shown'));
  fields.set(id, { name: nameOfField(gate, schema, id), drawsOn: [...new Set([...fields.get(id)?.drawsOn ?? [], ...drawsOn])] });
}
