import { READ_ONLY_TYPES, t } from '@sharetable/shared';
import { insteadOf } from './absent.ts';
import { GLOBALS, membersOf } from './kinds.ts';
import { namingAt, namingOfKeys } from './naming.ts';
import type { Naming } from './naming.ts';
import { firstPart, insideOf, keyOf, partsOf, wordOf } from './nodes.ts';
import type { Node } from './nodes.ts';
import type { Reading } from './Reading.ts';
import { brokenAt, isWrongAwait } from './syntax.ts';
import { closest, findNamed } from './world.ts';

/** `error`: the script would stop there. `warning`: probably not what was meant. `hint`: good to know. */
export interface Problem { from: number; to: number; level: 'error' | 'warning' | 'hint'; text: string; /** What to write there instead. */ fix?: { insert: string; label: string } }
const MOST_CODE = 500_000;
const MOST_PROBLEMS = 200;
// The names of the grammar for parts of the code. No text for people.
const PROPERTY = 'Property'; const SPREAD = 'Spread'; const EQUALS = 'Equals'; // no text
/** Every object has these. */
const OF_EVERYTHING = new Set(['toString', 'toJSON', 'valueOf', 'constructor', 'hasOwnProperty', 'toLocaleString']);
const OF_PROMISES = new Set(['then', 'catch', 'finally']);

/** What can be seen without running it. Nothing here keeps anybody from saving. */
export function problemsIn(reading: Reading): Problem[] {
  const { tree, code } = reading;
  const found: Problem[] = [];
  const broken = brokenAt(tree, code);
  if (broken) found.push(broken);
  if (code.length > MOST_CODE) found.push({ from: 0, to: 1, level: 'error',
    text: t('This has {count} characters. More than {most} can\'t be saved.', { count: code.length, most: MOST_CODE }) });
  tree.iterate({ enter: (cursor) => {
    if (found.length >= MOST_PROBLEMS) return false;
    const look = LOOKS[cursor.name];
    if (look) for (const one of look(reading, cursor.node)) found.push(one);
    return true;
  } });
  return found.sort((a, b) => a.from - b.from);
}

const at = ({ from, to }: Node, level: Problem['level'], text: string): Problem => ({ from, to, level, text });
const LOOKS: Readonly<Record<string, (reading: Reading, node: Node) => Problem[]>> = {
  String: text, TemplateString: text, ObjectExpression: keys, MemberExpression: member, PatternProperty: taken,
  VariableName(reading, node) {
    const name = reading.text(node);
    if (GLOBALS.some((one) => one.name === name) || node.parent?.getChild('typeof')) return [];
    const instead = insteadOf('', name);
    return instead && !reading.definition(node) ? [at(node, 'error', `${t('{name} isn\'t there.', { name })} ${instead}`)] : [];
  },
  AwaitExpression: (_, node) => (isWrongAwait(node) ? [at(node.firstChild ?? node, 'error', t('await only works in a function that has async in front of it'))] : []),
  ImportDeclaration: modules, ExportDeclaration: modules, DynamicImport: modules,
  TypeAnnotation: types, InterfaceDeclaration: types, TypeAliasDeclaration: types,
};
function modules(_: Reading, node: Node): Problem[] {
  return [at(node.firstChild ?? node, 'error', t('A script can\'t load modules, so there is no import and no export. Paste the functions you need into the code.'))];
}
function types(_: Reading, node: Node): Problem[] { return [at(node, 'error', t('Scripts are JavaScript. Take the types of TypeScript out.'))]; }

function text(reading: Reading, node: Node): Problem[] {
  // Names of properties are looked at with their object.
  if (node.parent?.name === 'Property' && !node.prevSibling) return [];
  const asked = wordOf(reading.code, node);
  if (asked === null || !insideOf(reading.code, node).isClosed) return [];
  if (node.parent?.name === 'MemberExpression') return ofInputs(reading, node.parent, node, asked);
  const naming = namingAt(reading, node);
  return naming ? unknown(reading, naming, asked, node) : [];
}
function keys(reading: Reading, node: Node): Problem[] {
  const properties = node.getChildren(PROPERTY);
  if (properties.length === 0) return [];
  const named = namingOfKeys(reading, node);
  if (!named || named.isGuess) return [];
  return properties.flatMap((property) => {
    const name = keyOf(reading.code, property);
    if (name === '__proto__' && property.firstChild) return [{
      ...at(property.firstChild, 'error', t('JavaScript doesn\'t take this name for a field unless it stands in brackets.')), fix: { insert: OWN_PROTO, label: t('Change to {name}', { name: OWN_PROTO }) } }];
    return name === null || !property.firstChild ? [] : unknown(reading, named.naming, name, property.firstChild);
  });
}
/** There is no such thing, or it can't be used like this. */
function unknown({ world, code }: Reading, naming: Naming, asked: string, node: Node): Problem[] {
  if (asked === '') return [at(node, 'warning', t('The name is missing here.'))];
  const missing = (sentence: string, names: readonly string[], level: Problem['level'] = 'error'): Problem[] => {
    const near = closest(asked, names);
    if (near === null) return [at(node, level, sentence)];
    const isText = /String$/.test(node.name);
    const { quote } = isText ? insideOf(code, node) : { quote: '\'' };
    return [{ ...at(node, level, `${sentence} ${t('Did you mean "{name}"?', { name: near })}`), fix: { insert: inQuotes(near, quote), label: t('Change to "{name}"', { name: near }) } }];
  };
  switch (naming.of) {
    case 'table': return findNamed(world.tables, asked) ? [] : missing(t('This base has no table "{name}".', { name: asked }), world.tables.map(({ name }) => name));
    case 'secret': return world.secrets.includes(asked) ? [] : missing(t('This step has no secret "{name}". Add it in the settings of the step.', { name: asked }), world.secrets);
    case 'output': return world.outputs.some(({ name }) => name === asked) ? [] : missing(t('The step doesn\'t declare an output "{name}", so later steps can\'t use it. It only stands in the history.', { name: asked }),
      world.outputs.map(({ name }) => name), 'hint');
    case 'view': {
      const views = naming.table ? naming.table.views : world.tables.flatMap((table) => table.views);
      return findNamed(views, asked) ? [] : missing(naming.table ? t('The table "{table}" has no view "{name}".', { table: naming.table.name, name: asked })
        : t('No table has a view "{name}".', { name: asked }), views.map(({ name }) => name));
    }
    case 'field': {
      const fields = naming.table ? naming.table.fields : world.tables.flatMap((table) => table.fields);
      const field = findNamed(fields, asked);
      if (!field) return missing(naming.table ? t('The table "{table}" has no field "{name}".', { table: naming.table.name, name: asked }) : t('No table has a field "{name}".', { name: asked }), fields.map(({ name }) => name));
      return naming.writes && naming.table && READ_ONLY_TYPES.has(field.type) ? [at(node, 'error', t('"{name}" is filled by the server, so a script can\'t write to it.', { name: field.name }))] : [];
    }
  }
}
/** Without the brackets it sets what an object inherits from, with quotes too. */
export const OWN_PROTO = '[\'__proto__\']';
export const inQuotes = (name: string, quote: string): string => `${quote}${escaped(name, quote)}${quote}`;
export const escaped = (name: string, quote: string): string => name.replaceAll('\\', '\\\\').replaceAll(quote, `\\${quote}`).replaceAll('\n', '\\n').replaceAll('\r', '\\r')
  .replaceAll('${', quote === '`' ? '\\${' : '${');

/** `config.name` and `config['name']`. */
function ofInputs(reading: Reading, node: Node, key: Node, name: string): Problem[] {
  const object = firstPart(node);
  if (!object || reading.held(object)?.is !== 'inputs' || OF_EVERYTHING.has(name) || reading.world.inputs.includes(name)) return [];
  const near = closest(name, reading.world.inputs);
  return [at(key, 'warning', near === null ? t('This step has no input "{name}", so this is undefined. Add it in the settings of the step.', { name })
    : `${t('This step has no input "{name}", so this is undefined.', { name })} ${t('Did you mean "{name}"?', { name: near })}`)];
}
function member(reading: Reading, node: Node): Problem[] {
  const [object, key] = partsOf(node);
  if (!object || key?.name !== 'PropertyName') return [];
  const name = reading.text(key);
  const held = reading.held(object);
  if (held?.is === 'inputs') return ofInputs(reading, node, key, name);
  if (held?.is === 'promise' && !OF_PROMISES.has(name)) return [at(key, 'warning', t('This isn\'t there yet: put await in front of what comes before .{name}, in brackets.', { name }))];
  if (held?.is !== 'thing' || OF_EVERYTHING.has(name)) return [];
  const members = membersOf(held.kind);
  if (members.some((one) => one.name === name)) return [];
  const instead = insteadOf(held.kind, name);
  if (instead) return [at(key, 'error', `${t('{name} isn\'t there.', { name })} ${instead}`)];
  const near = closest(name, members.map((one) => one.name));
  return [{ ...at(key, 'warning', [t('There is no {name} here.', { name }), near !== null && t('Did you mean {name}?', { name: near })].filter(Boolean).join(' ')),
    ...(near === null ? {} : { fix: { insert: near, label: t('Change to {name}', { name: near }) } }) }];
}
/** `const { name } = input.config()` */
function taken(reading: Reading, node: Node): Problem[] {
  const pattern = node.parent;
  const name = node.getChild(SPREAD) ? null : keyOf(reading.code, node);
  if (!pattern || name === null || !node.firstChild) return [];
  const held = reading.takenApart(pattern);
  if (held?.is === 'promise') return node.prevSibling?.name === '{' ? [at(node, 'warning', t('This isn\'t there yet: put await after the equals sign.'))] : [];
  if (held?.is !== 'inputs' || reading.world.inputs.includes(name) || node.getChild(EQUALS)) return [];
  return [at(node.firstChild, 'warning', t('This step has no input "{name}", so this is undefined. Add it in the settings of the step.', { name }))];
}
