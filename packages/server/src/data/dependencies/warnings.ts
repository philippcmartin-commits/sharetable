import { spoken, t, tCount } from '@sharetable/shared';
import type { DependencyItem, DependencyKind, Said } from '@sharetable/shared';
import type { RecordStore } from '../records/store.ts';
import type { Builder } from '../structure/request.ts';
import { rulesReading } from '../structure/reach.ts';
import type { BaseSchema } from '../memory/schema.ts';
import { inScripts } from '../automations/uses.ts';
import { placesWarning } from '../extensions/uses.ts';
import { quoted } from '../../language/said.ts';
import { followWarnings, syncWarnings } from '../syncs/uses.ts';
import { linkWarnings } from '../viewLinks/warnings.ts';
import { usesOf } from './read.ts';
import { askingFor } from './uses.ts';
import type { FieldId, Use } from './uses.ts';

type Of<K extends DependencyKind> = Extract<DependencyItem, { kind: K }>;
const listed = (items: readonly { name: string }[]): { names: Said } => ({ names: quoted(items.map(({ name }) => name)) });

/**
 * What "Show dependencies" lists, as sentences for whoever is about to delete, change or rename a field. From the same uses, so that the two can't contradict
 * each other. `ids`: with a link also the field at its other end, which goes along.
 */
export function fieldWarnings(store: RecordStore, builder: Pick<Builder, 'gate' | 'may'>, schema: BaseSchema, ids: readonly FieldId[], change: 'deleted' | 'changed' | 'renamed'): string[] {
  const around = usesOf(askingFor(store, builder, schema), ids);
  const uses = around.filter(({ way }) => way === 'usedBy');
  const sure = uses.filter(({ isGuess, item }) => !isGuess && !(item?.kind === 'field' && ids.includes(item.id)));
  const guesses = uses.filter(({ isGuess }) => isGuess);
  const maybe = itemsOf(guesses, 'automation').filter(({ id }) => !itemsOf(sure, 'automation').some((one) => one.id === id));
  const inScript = maybe.length > 0 ? [inScripts(maybe.length, listed(maybe).names, change)] : [];
  // Whoever goes by the ID notices nothing of a new name.
  if (change === 'renamed') return [...inScript, ...(guesses.some(({ item }) => !item) ? [t('Something that you can’t see may use this by its old name.')] : [])];
  // Of a sync also the one that fills the field: it has to let go of it first.
  return [
    ...boundOutside(store, builder, schema, ids), ...(change === 'deleted' ? lost(sure) : []), ...automationWarnings(itemsOf(sure, 'automation'), change), ...inScript,
    ...(change === 'deleted' ? [...extensionWarnings(sure), ...syncWarnings(store.db, builder.gate, ids, new Set(itemsOf(around, 'sync').map(({ id }) => id)))] : []),
    // Without the field strangers see less, so only that a page closes is news.
    ...(change === 'deleted' ? linkWarnings(store, builder, schema, { ...schema, fields: new Map([...schema.fields].filter(([id]) => !ids.includes(id))) }).leftOut : []),
    ...followWarnings(store.db, builder.gate, schema.id, ids, change),
    ...([...sure, ...guesses].some(({ item }) => !item) ? [t('Something that you can’t see uses this, or may use it.')] : []),
  ];
}
/** Of a rule for people who have an interface only: they notice what it opens before anybody here does. Whoever has only single tables here reads that something uses the field, and no more. */
function boundOutside({ db, opening }: RecordStore, { gate, may }: Pick<Builder, 'gate' | 'may'>, schema: BaseSchema, ids: readonly FieldId[]): string[] {
  if (!may('schema.manage', { level: 'base', id: schema.id })) return [];
  const rules = new Set(rulesReading(db, schema, ids).map(({ id }) => id));
  const { who, others } = rules.size > 0 ? opening.boundBy(schema.id, rules, gate.actor) : { who: [], others: 0 };
  if (who.length === 0 && others === 0) return [];
  return [t('A rule goes by this field, and it decides what {who} see through an interface. Afterwards they may see other records, or none. Look at the interface then with “Look at it as somebody”.', {
    who: who.length > 0 ? spoken(quoted(who)) : t('people from outside'),
  })];
}
/** Each thing once, also if it uses both ends of a link. */
const itemsOf = <K extends DependencyKind>(uses: readonly Use[], kind: K): Of<K>[] =>
  [...new Map(uses.flatMap(({ item }) => (item?.kind === kind ? [[item.id as string, item as Of<K>] as const] : []))).values()];

function lost(sure: readonly Use[]): string[] {
  const [fields, views, pages, rules] = [itemsOf(sure, 'field'), itemsOf(sure, 'view'), itemsOf(sure, 'page'), itemsOf(sure, 'rule')];
  return [
    ...(fields.length > 0 ? [tCount(fields.length, 'The field {names} uses this. Afterwards it stops working or shows something else.',
      'The fields {names} use this. Afterwards they stop working or show something else.', listed(fields))] : []),
    ...(views.length > 0 ? [tCount(views.length, 'The view {names} uses this. Afterwards it shows something else.', 'The views {names} use this. Afterwards they show something else.', listed(views))] : []),
    ...(pages.length > 0 ? [tCount(pages.length, 'The page {names} uses this. Afterwards something is missing there.', 'The pages {names} use this. Afterwards something is missing there.', listed(pages))] : []),
    ...(rules.length > 0 ? [tCount(rules.length, 'An access rule names this. Check afterwards who sees what.', '{count} access rules name this. Check afterwards who sees what.')] : []),
  ];
}
function automationWarnings(automations: readonly Of<'automation'>[], change: 'deleted' | 'changed'): string[] {
  const runs = ({ state, versions }: Of<'automation'>): boolean => state !== 'off' && versions !== 'draft';
  const [running, resting] = [automations.filter(runs), automations.filter((one) => !runs(one))];
  return [
    ...(running.length === 0 ? [] : [change === 'deleted'
      ? tCount(running.length, 'The automation {names} uses this. It will fail or no longer start.', 'The automations {names} use this. They will fail or no longer start.', listed(running))
      : tCount(running.length, 'The automation {names} uses this. Check whether it still does what you want.', 'The automations {names} use this. Check whether they still do what you want.', listed(running))]),
    ...(resting.length > 0 ? [tCount(resting.length, 'The automation {names} uses this in a draft, or while switched off.', 'The automations {names} use this in a draft, or while switched off.', listed(resting))] : []),
  ];
}
function extensionWarnings(sure: readonly Use[]): string[] {
  const places = itemsOf(sure, 'extension');
  if (places.length === 0) return [];
  return [placesWarning(places.map(({ name }) => name), true)];
}
