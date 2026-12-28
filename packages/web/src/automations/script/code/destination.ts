import type { Reading } from './Reading.ts';
import { argumentsOf, firstPart, isFunction, keyOf, partAfter, partsOf } from './nodes.ts';
import type { Node } from './nodes.ts';
import type { ScriptMember } from './kinds.ts';
import type { Table } from './world.ts';

/** Where a value ends up: as which argument of which function, and how deep inside of it. "[]" is an entry of a list, "{}" the name of a property. */
export interface Destination { owner: string; member: ScriptMember; table: Table | null; index: number; path: readonly string[] }
/** So many variables and functions are followed, then it isn't clear. */
const MOST_STEPS = 60;

/** Follows a value upwards, through lists, objects, variables and functions that make entries, until it is handed to a function of ours. */
export function destinationOf(reading: Reading, node: Node, path: readonly string[]): Destination | null {
  let left = MOST_STEPS;
  const follow = (from: Node, inside: readonly string[]): Destination | null => {
    left -= 1;
    const parent = from.parent;
    if (left < 0 || !parent || inside.length > 6) return null;
    switch (parent.name) {
      case 'ParenthesizedExpression': case 'ConditionalExpression': case 'AwaitExpression': return follow(parent, inside);
      case 'BinaryExpression': return parent.getChild('LogicOp') ? follow(parent, inside) : null;
      case 'ArrayExpression': return follow(parent, from.prevSibling?.name === 'Spread' ? inside : ['[]', ...inside]);
      case 'Property': return parent.parent && follow(parent.parent, [keyOf(reading.code, parent) ?? '', ...inside]);
      case 'VariableDeclaration': return from.prevSibling?.name === 'Equals' ? throughName(from.prevSibling.prevSibling, inside, null) : null;
      case 'AssignmentExpression': return from.prevSibling?.name === 'Equals' ? throughName(from.prevSibling.prevSibling, inside, null) : null;
      case 'ArrowFunction': return partAfter(from) === null ? throughFunction(parent, inside) : null;
      case 'ReturnStatement': { let made: Node | null = parent; while (made && !isFunction(made)) made = made.parent; return made && throughFunction(made, inside); }
      case 'ArgList': return throughCall(parent, partsOf(parent).findIndex((one) => one.from === from.from), inside);
      // The list itself goes on: `updates.splice(0, 50)`.
      case 'MemberExpression': {
        const name = partAfter(from);
        return name?.name === 'PropertyName' && /^(slice|splice|filter|concat)$/.test(reading.text(name)) && parent.parent?.name === 'CallExpression' ? follow(parent.parent, inside) : null;
      }
      default: return null;
    }
  };
  const throughName = (name: Node | null, inside: readonly string[], without: Node | null): Destination | null => {
    const definition = name && /^Variable(Definition|Name)$/.test(name.name) ? reading.definition(name) : null;
    if (!definition) return null;
    for (const use of reading.names.usesOf(definition)) {
      if (use.from === name?.from || use.from === without?.from) continue;
      // `{ id, fields }` uses the variable "fields" as the property of the same name.
      const found = use.name === 'PropertyDefinition' ? (use.parent?.parent ? follow(use.parent.parent, [definition.name, ...inside]) : null) : follow(use, inside);
      if (found) return found;
    }
    return null;
  };
  const throughFunction = (made: Node, inside: readonly string[]): Destination | null => {
    const call = made.parent?.name === 'ArgList' ? made.parent.parent : null;
    const callee = call && firstPart(call);
    if (!call || callee?.name !== 'MemberExpression' || argumentsOf(call)[0]?.from !== made.from) return null;
    const name = reading.text(callee.lastChild ?? callee);
    return name === 'map' ? follow(call, ['[]', ...inside]) : name === 'flatMap' ? follow(call, inside) : null;
  };
  const throughCall = (list: Node, index: number, inside: readonly string[]): Destination | null => {
    const callee = list.parent && firstPart(list.parent);
    if (!callee || index < 0) return null;
    const object = callee.name === 'MemberExpression' ? firstPart(callee) : null;
    if (object?.name === 'VariableName' && /^(push|unshift)$/.test(reading.text(callee.lastChild ?? callee))) return throughName(object, ['[]', ...inside], object);
    const held = reading.held(callee);
    return held?.is === 'method' ? { owner: held.owner, member: held.member, table: held.table, index, path: inside } : null;
  };
  // An argument that isn't written yet has no node: then the list of arguments is asked for with its number.
  return node.name === 'ArgList' ? throughCall(node, Number(path[0] ?? 0), path.slice(1)) : follow(node, path);
}

/** Names of properties that an option can have at this depth, read from the type in the reference: "{ fields?: …, sorts?: { field: … }[] }". */
export function optionsAt(type: string, path: readonly string[]): string[] {
  let inside = type;
  for (const part of path) {
    inside = part === '[]' ? inside.replace(/\[\]$/, '') : propertiesOf(inside).find(([name]) => name === part)?.[1] ?? '';
  }
  return propertiesOf(inside).map(([name]) => name);
}
function propertiesOf(type: string): [name: string, type: string][] {
  if (!type.startsWith('{') || !type.endsWith('}')) return [];
  const parts: string[] = [''];
  let depth = 0;
  for (const sign of type.slice(1, -1)) {
    if ('({['.includes(sign)) depth += 1;
    if (')}]'.includes(sign)) depth -= 1;
    if (depth === 0 && (sign === ',' || sign === ';')) parts.push(''); else parts[parts.length - 1] += sign;
  }
  return parts.map((part): [string, string] => { const [name = '', rest = ''] = part.trim().split(/\??: (.*)/s); return [name, rest]; }).filter(([name]) => name !== '');
}
