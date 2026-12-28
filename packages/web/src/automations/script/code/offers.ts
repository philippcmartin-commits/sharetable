import { READ_ONLY_TYPES, t } from '@sharetable/shared';
import { FIELD_NAMES } from '../../../fields/fieldTypes.ts';
import { destinationOf, optionsAt } from './destination.ts';
import { GLOBALS, LIST_MEMBERS, membersOf, signatureOf } from './kinds.ts';
import type { Held, ScriptMember } from './kinds.ts';
import { namingAt, namingOfKeys } from './naming.ts';
import type { Naming } from './naming.ts';
import { firstPart, insideOf, keyOf, partsOf } from './nodes.ts';
import type { Node } from './nodes.ts';
import type { Reading } from './Reading.ts';
import type { World } from './world.ts';

/** `id`: it is a table, a field or a view, and may be written as its ID. `writes`: how it goes into the code. */
export interface Offer { label: string; detail: string; info: string; kind: 'table' | 'field' | 'view' | 'input' | 'secret' | 'output' | 'function' | 'value' | 'class' | 'option';
  writes: 'text' | 'key' | 'plain'; id?: string }
/** `from`: where the letters begin that are there already. */
interface Offers { from: number; offers: Offer[] }
// The names of the grammar for parts of the code. No text for people.
const PROPERTY = 'Property'; const INTERPOLATION = 'Interpolation'; // no text
const PLACES = /^(String|TemplateString|PropertyName|PropertyDefinition|VariableName|VariableDefinition)$/;

/** What fits at this place. null: nothing that we know. */
export function offersAt(reading: Reading, at: number, isAsked: boolean): Offers | null {
  const node = reading.tree.resolveInner(at, -1);
  if (node.name === 'String' || node.name === 'TemplateString' || node.parent?.name === 'String') return inText(reading, node.parent?.name === 'String' ? node.parent : node, at);
  if (/Comment|RegExp|^Escape$/.test(node.name)) return null;
  const isWord = PLACES.test(node.name) && node.to >= at;
  const from = isWord ? node.from : at;
  const object = objectBefore(reading, node, from);
  if (object) return some(from, membersFor(reading, reading.held(object)));
  // Behind a dot that belongs to something unknown there is nothing to say.
  if (/\.\s*$/.test(reading.code.slice(Math.max(0, from - 200), from)) && !/\.\.\.\s*$/.test(reading.code.slice(Math.max(0, from - 200), from))) return null;
  const around = isWord ? node.parent : node;
  const outer = /^(Property|PatternProperty)$/.test(around?.name ?? '') ? around?.parent ?? null : outward(around, at);
  if (outer?.name === 'ObjectPattern') return some(from, inPattern(reading, outer, from));
  if (outer?.name === 'ObjectExpression' && isKeyPlace(reading.code, from)) return some(from, keysFor(reading, outer, from));
  if (!isWord && !isAsked) return null;
  if (node.name === 'VariableDefinition' || node.name === 'PropertyDefinition') return null;
  return some(from, [...argumentsFor(reading, outer, from), ...GLOBALS.map(offerOf)]);
}
const some = (from: number, offers: Offer[]): Offers | null => (offers.length > 0 ? { from, offers } : null);
/** Out of signs and half-written pieces to what is around them. */
function outward(node: Node | null, at: number): Node | null {
  let around = node;
  while (around && (!/^[A-Z]/.test(around.name) || around.type.isError || (around.to <= at && around.lastChild !== null && /^[)\]}]$/.test(around.lastChild.name)))) around = around.parent;
  return around;
}
const isKeyPlace = (code: string, from: number): boolean => /[{,]\s*$/.test(code.slice(Math.max(0, from - 500), from).replace(/\/\*[^*]*\*\//g, ''));
/** What stands before the dot. */
function objectBefore(reading: Reading, node: Node, from: number): Node | null {
  const dot = /\??\.\s*$/.exec(reading.code.slice(Math.max(0, from - 200), from));
  if (!dot || dot[0].length === 0) return null;
  let around: Node | null = node;
  while (around && around.name !== 'MemberExpression') around = around.to - around.from > 100_000 ? null : around.parent;
  const object = around && firstPart(around);
  return object && object.to <= from ? object : null;
}

const offerOf = (member: ScriptMember): Offer => ({ label: member.name, detail: signatureOf(member), info: member.text, kind: member.kind, writes: 'plain' });
function membersFor(reading: Reading, held: Held | null): Offer[] {
  switch (held?.is) {
    case 'thing': return membersOf(held.kind).map(offerOf);
    case 'inputs': return inputs(reading.world);
    case 'list': case 'several': return LIST_MEMBERS.map(offerOf);
    case 'object': return held.node.getChildren(PROPERTY).flatMap((one) => { const name = keyOf(reading.code, one); return name !== null && /^[\p{ID_Start}$_][\p{ID_Continue}$]*$/u.test(name)
      ? [{ label: name, detail: '', info: t('From this script.'), kind: 'value', writes: 'plain' } satisfies Offer] : []; });
    default: return [];
  }
}
const inputs = (world: World): Offer[] => world.inputs.map((name) => ({ label: name, detail: t('input'), info: t('An input of this step.'), kind: 'input', writes: 'plain' }));

function inText(reading: Reading, node: Node, at: number): Offers | null {
  // With something to fill in it is no name that we know, and choosing one would take that away.
  if (node.getChild(INTERPOLATION)) return null;
  const { from, to } = insideOf(reading.code, node);
  if (at < from || at > to) return null;
  if (node.parent?.name === 'MemberExpression') {
    const object = firstPart(node.parent);
    return object && reading.held(object)?.is === 'inputs' ? some(from, inputs(reading.world).map((one) => ({ ...one, writes: 'text' }))) : null;
  }
  const object = node.parent?.name === 'Property' && !node.prevSibling ? node.parent.parent : null;
  if (object) return some(from, keysFor(reading, object, node.from).map((one) => ({ ...one, writes: 'text' })));
  const naming = namingAt(reading, node);
  return naming ? some(from, named(reading.world, naming, 'text')) : null;
}
/** Everything that has a name of this kind. */
function named(world: World, naming: Naming, writes: Offer['writes']): Offer[] {
  switch (naming.of) {
    case 'table': return world.tables.map(({ id, name, description }) => ({ label: name, detail: t('table'), info: description, kind: 'table', writes, id }));
    case 'secret': return world.secrets.map((name) => ({ label: name, detail: t('secret'), info: t('A secret that this step may use.'), kind: 'secret', writes }));
    case 'output': return world.outputs.map(({ name, type }) => ({ label: name, detail: type, info: t('An output of this step.'), kind: 'output', writes }));
    // Where the table isn't clear, all of them, with its name beside each.
    case 'view': return (naming.table ? [naming.table]
      : world.tables).flatMap((table) => table.views.map(({ id, name }): Offer => ({ label: name, detail: naming.table ? t('view') : table.name, info: '', kind: 'view', writes, id })));
    case 'field': return (naming.table ? [naming.table] : world.tables).flatMap((table) => table.fields.filter(({ type }) => !naming.writes || !READ_ONLY_TYPES.has(type))
      .map(({ id, name, type, description }): Offer => ({ label: name, detail: naming.table ? FIELD_NAMES[type] : table.name, info: description, kind: 'field', writes, id })));
  }
}
function keysFor(reading: Reading, object: Node, from: number): Offer[] {
  const there = new Set(object.getChildren(PROPERTY).filter((one) => one.from !== from).map((one) => keyOf(reading.code, one)));
  const naming = namingOfKeys(reading, object)?.naming;
  const goes = naming ? null : destinationOf(reading, object, []);
  const type = goes?.member.parameters[goes.index]?.type;
  const options = type === undefined ? [] : optionsAt(type, goes?.path ?? []).map((name): Offer => ({ label: name, detail: t('option'), info: '', kind: 'option', writes: 'plain' }));
  return [...naming ? named(reading.world, naming, 'key') : options].filter(({ label, id }) => !there.has(label) && !(id !== undefined && there.has(id)));
}
function inPattern(reading: Reading, pattern: Node, from: number): Offer[] {
  const there = new Set(pattern.getChildren('PatternProperty').filter((one) => one.from !== from).map((one) => keyOf(reading.code, one)));
  return membersFor(reading, reading.takenApart(pattern)).filter(({ label }) => !there.has(label));
}
/** Names in quotes where an argument or an entry of a list is one, before anybody has written the quotes. */
function argumentsFor(reading: Reading, around: Node | null, from: number): Offer[] {
  if (around?.name !== 'ArgList' && around?.name !== 'ArrayExpression') return [];
  const index = partsOf(around).filter((one) => one.to < from).length;
  const naming = around.name === 'ArgList' ? namingAt(reading, around, [String(index)]) : namingAt(reading, around, ['[]']);
  return naming ? named(reading.world, naming, 'text') : [];
}
