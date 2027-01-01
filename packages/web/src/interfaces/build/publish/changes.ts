import { list, t } from '@toastable/shared';
import type { BaseDescription, Id, PageConfig } from '@toastable/shared';
import { sameContent } from '../../../drafts/sameContent.ts';
import { besideName, givenBy, namerIn, partsIn, tableName } from './given.ts';
import type { Given } from './given.ts';
import type { Part } from '../draft/used.ts';

type Base = Pick<BaseDescription, 'tables'>;
const NOTHING: Omit<Given, 'tableId'> = { seen: [], unseen: new Map(), editable: [], records: 'some', creates: false, deletes: false, comments: false, chosen: [], asked: [], filledIn: [], buttons: [], addresses: [],
  writing: [], removing: [], beside: [] };
const without = <T>(all: readonly T[], others: readonly T[]): T[] => all.filter((one) => !others.includes(one));

/** What is different for readers once this is published. The first lines are about what they see and may do. */
export function changesFor(before: PageConfig, after: PageConfig, base: Base): string[] {
  if (sameContent(before, after)) return [];
  const [old, now] = [givenBy(before), givenBy(after)];
  const tables = [...new Set([...now, ...old].map(({ tableId }) => tableId))];
  const lines = tables.flatMap((tableId) => inTable(tableId, old.find((one) => one.tableId === tableId), now.find((one) => one.tableId === tableId), base));
  if (before.type !== after.type) return [...lines, t('It is another kind of page.')];
  if (before.type === 'dashboard' && after.type === 'dashboard') lines.push(...onDashboard(before.items, after.items));
  const pairs = pairsOf(partsIn(before), partsIn(after)).map(([one, other]) => [one.source, other.source] as const);
  if (pairs.some(([one, other]) => !sameContent([one.tableId, one.filter], [other.tableId, other.filter]))) lines.push(t('Other conditions decide which records are there.'));
  if (pairs.some(([one, other]) => !sameContent([one.tableId, one.rows], [other.tableId, other.rows]))) lines.push(t('In an open record the fields stand in another place.'));
  lines.push(...inFields(before, after, base), ...inShowing(before, after, base));
  if (before.description !== after.description) lines.push(t('The description is another one.'));
  if ('layout' in before && 'layout' in after && !sameContent([before.layout, before.color], [after.layout, after.color])) lines.push(t('The records look different.'));
  if ('buttons' in before && 'buttons' in after && !sameContent(before.buttons, after.buttons)) {
    const [gone, added] = [without(before.buttons.map(({ label }) => label), after.buttons.map(({ label }) => label)), without(after.buttons.map(({ label }) => label),
      before.buttons.map(({ label }) => label))];
    lines.push(...added.map((label) => t('New button: “{label}”.', { label })), ...gone.map((label) => t('The button “{label}” is gone.', { label })), ...(gone.length + added.length === 0
      ? [t('A button does something else.')] : []));
  }
  if (before.type === 'extension' && after.type === 'extension') {
    if (before.extensionId !== after.extensionId) lines.push(t('Another extension draws the page.'));
    else if (before.version !== after.version) lines.push(after.version === 'newest' ? t('From now on it always uses the newest version of the extension.') : t('It uses version {version} of the extension.', { version: after.version }));
    if (!sameContent(before.settings, after.settings)) lines.push(t('The extension has other settings.'));
  }
  if (before.type === 'overview' && after.type === 'overview') {
    if (before.text !== after.text) lines.push(t('The text is another one.'));
    if (!sameContent(before.pageIds, after.pageIds)) lines.push(t('It leads to other pages.'));
  }
  return lines.length > 0 ? lines : [t('Something else is different, such as the order, a text or a chart.')];
}
/** Each part beside what it was before, also when only their order is another one. They have no ID, so the most alike belong together. None if some came or went: other lines say that. */
function pairsOf(before: readonly Part[], after: readonly Part[]): [Part, Part][] {
  if (before.length !== after.length) return [];
  const [left, open, pairs] = [[...before], [...after], [] as [Part, Part][]];
  const nameOf = (part: Part): unknown => ['title' in part ? [part.kind, part.title] : part.type, part.source.tableId];
  const alike: ((a: Part, b: Part) => boolean)[] = [sameContent, (a, b) => sameContent(nameOf(a), nameOf(b)), (a, b) => a.source.tableId === b.source.tableId, () => true];
  for (const isAlike of alike) {
    for (const part of [...open]) {
      const at = left.findIndex((other) => isAlike(other, part));
      const [found] = at < 0 ? [] : left.splice(at, 1);
      if (found) { pairs.push([found, part]); open.splice(open.indexOf(part), 1); }
    }
  }
  return pairs;
}
function inTable(tableId: Id<'table'>, before: Given | undefined, after: Given | undefined, base: Base): string[] {
  const nameOf = namerIn(base, tableId);
  const table = tableName(base, tableId);
  if (!after) return [t('Nothing of {table} is on the page any more.', { table })];
  const old = before ?? NOTHING;
  const say = (ids: Given['seen'], words: (names: string) => string): string[] => (ids.length > 0 ? [words(list(ids.map(nameOf)))] : []);
  const right = (key: 'creates' | 'deletes' | 'comments', given: string, taken: string): string[] => (old[key] === after[key] ? [] : [after[key] ? given : taken]);
  return [
    ...(before ? [] : [t('The page now shows something of {table}.', { table })]),
    ...say(without(after.seen, old.seen), (names) => t('They see more of {table}: {names}.', { table, names })),
    ...(before && old.records === 'some' && after.records === 'all' && after.asked.length === 0 ? [t('They see all records of {table} and not only some.', { table })] : []),
    ...say(without(after.editable, old.editable), (names) => t('Now they can change {names}.', { names })),
    ...say(without(after.asked, old.asked), (names) => t('The form also asks for {names}.', { names })),
    ...say(without(old.seen, after.seen), (names) => t('They don\'t see {names} any more.', { names })),
    ...(old.records === 'all' && after.records === 'some' ? [t('Only records of {table} that fit the conditions are left.', { table })] : []),
    ...say(without(old.editable, after.editable).filter((id) => after.seen.includes(id)), (names) => t('They can\'t change {names} any more.', { names })),
    ...say(without(after.filledIn, old.filledIn), (names) => t('The form also fills in {names} by itself.', { names })),
    ...say(without(old.filledIn, after.filledIn), (names) => t('The form doesn\'t fill in {names} by itself any more.', { names })),
    ...say(without(old.asked, after.asked), (names) => t('The form doesn\'t ask for {names} any more.', { names })),
    ...(after.asked.length > 0 ? [] : right('creates', t('Now they can add records in {table}.', { table }), t('They can\'t add records in {table} any more.', { table }))),
    ...right('deletes', t('Now they can delete records in {table}.', { table }), t('They can\'t delete records in {table} any more.', { table })),
    ...right('comments', t('Now they can write comments in {table}.', { table }), t('They can\'t write comments in {table} any more.', { table })),
  ];
}
/** What was set for the same field: which records it offers, and what a form writes into it. */
function inFields(before: PageConfig, after: PageConfig, base: Base): string[] {
  const [old, now] = [fieldsOf(before), fieldsOf(after)];
  return [...now].flatMap(([key, field]) => {
    const other = old.get(key);
    if (!other) return [];
    const name = namerIn(base, field.tableId)(field.fieldId);
    const beside = field.shows !== undefined && field.shows !== other.shows ? besideName(base, field.tableId, field.fieldId, field.shows) : null;
    return [
      ...(field.offers && other.offers && !sameContent(field.offers, other.offers) ? [t('Other records can be chosen in {name}.', { name })] : []),
      ...(beside ? [t('In {name}, they now also read “{other}” beside the names.', { name, other: beside })] : []),
      ...(field.writes !== undefined && other.writes !== undefined && !sameContent(field.writes, other.writes) ? [t('The form fills in something else for {name}.', { name })] : []),
    ];
  });
}
/** Fields that are there before and after, and are now shown for other records. */
function inShowing(before: PageConfig, after: PageConfig, base: Base): string[] {
  const conditions = (config: PageConfig) => partsIn(config).flatMap(({ source: { tableId, fields } }) => fields.filter(({ shown }) => shown).map(({ fieldId, showIf }) => ({ tableId, fieldId, showIf: showIf ?? null })));
  const old = Map.groupBy(conditions(before), ({ fieldId }) => fieldId);
  return [...Map.groupBy(conditions(after), ({ fieldId }) => fieldId)].flatMap(([id, now]) => {
    const other = old.get(id);
    const [first] = now;
    return first && other && !sameContent(other.map(({ showIf }) => showIf), now.map(({ showIf }) => showIf)) ? [t('Other conditions decide when {name} is shown.', { name: namerIn(base, first.tableId)(id) })] : [];
  });
}
interface SetField { tableId: Id<'table'>; fieldId: Id<'field'>; offers: unknown[] | null; writes: unknown; /** What stands beside the names of records. */ shows?: Id<'field'> | undefined }
function fieldsOf(config: PageConfig): Map<string, SetField> {
  const all = new Map<string, SetField>();
  for (const { source: { tableId, fields } } of partsIn(config)) {
    for (const { fieldId, linkChoices } of fields.filter(({ editable, linkChoices }) => editable && linkChoices)) {
      const key = `${tableId} ${fieldId}`;
      all.set(key, { tableId, fieldId, offers: [...all.get(key)?.offers ?? [], linkChoices], writes: undefined });
    }
  }
  if (config.type === 'form') {
    const { tableId } = config;
    for (const { fieldId, asked, linkChoices, linkShows, defaultValue } of config.fields) {
      all.set(`${tableId} ${fieldId}`, { tableId, fieldId, offers: asked && linkChoices ? [linkChoices] : null, writes: asked ? undefined : defaultValue, shows: asked && linkChoices ? linkShows : undefined });
    }
  }
  return all;
}
type Items = Extract<PageConfig, { type: 'dashboard' }>['items'];
const UNNAMED: Readonly<Record<Items[number]['kind'], string>> = { number: t('a number'), chart: t('a chart'), list: t('a list'), text: t('a text'), button: t('a button') };
function onDashboard(before: Items, after: Items): string[] {
  const titles = (items: Items): string[] => items.map(({ title, kind }) => title.trim() || UNNAMED[kind]);
  const left = titles(before);
  const added = titles(after).filter((title) => { const at = left.indexOf(title); if (at >= 0) left.splice(at, 1); return at < 0; });
  return [...(added.length > 0 ? [t('New on the dashboard: {names}.', { names: list(added) })] : []), ...(left.length > 0 ? [t('Not on the dashboard any more: {names}.', { names: list(left) })] : [])];
}
