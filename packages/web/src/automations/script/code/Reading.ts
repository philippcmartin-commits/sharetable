import { EACH_ENTRY, GLOBALS, ONE_ENTRY, SAME_ENTRIES, common, heldBy, kindOfClass, membersOf } from './kinds.ts';
import type { Held } from './kinds.ts';
import { Names } from './names.ts';
import type { Definition } from './names.ts';
import { argumentsOf, everyChild, firstPart, isFunction, keyOf, partAfter, partsOf, textOf, valueOfProperty, wordOf } from './nodes.ts';
import type { Node, Tree } from './nodes.ts';
import { findNamed } from './world.ts';
import type { World } from './world.ts';

/** The code as far as it can be understood without running it: which table a variable holds, what a call gives. Whatever isn't clear is null, never a guess. */
export class Reading {
  readonly tree: Tree;
  readonly code: string;
  readonly world: World;
  readonly names: Names;
  readonly #known = new Map<string, Held | null>();
  constructor(tree: Tree, code: string, world: World) { this.tree = tree; this.code = code; this.world = world; this.names = new Names(tree, code); }

  text(node: Node): string { return textOf(this.code, node); }
  /** The text that a value is, written out or in a variable that never changes. */
  word(node: Node | null): string | null { const held = node && this.held(node); return held?.is === 'text' ? held.text : null; }
  definition(node: Node): Definition | null { return this.names.find(this.text(node), node.from); }

  held(node: Node): Held | null {
    const key = `${node.name} ${node.from} ${node.to}`;
    const known = this.#known.get(key);
    if (known !== undefined) return known;
    // A variable that is made from itself finds this instead of going round in circles.
    this.#known.set(key, null);
    const held = this.#look(node);
    this.#known.set(key, held);
    return held;
  }
  #look(node: Node): Held | null {
    const first = firstPart(node);
    switch (node.name) {
      case 'String': case 'TemplateString': { const text = wordOf(this.code, node); return text === null ? null : { is: 'text', text }; }
      case 'ParenthesizedExpression': return first && this.held(first);
      case 'AwaitExpression': { const held = first && this.held(first); return held?.is === 'promise' ? held.of : held; }
      case 'VariableName': return this.#variable(node);
      case 'MemberExpression': return this.#member(node);
      case 'CallExpression': return this.#call(node);
      case 'NewExpression': { const name = first && this.definition(first) === null ? this.text(first) : '';
        return GLOBALS.some((one) => one.name === name && one.kind === 'class') ? heldBy(name, null) : null; }
      case 'ObjectExpression': return { is: 'object', node };
      case 'ArrayExpression': return this.#array(node);
      case 'ArrowFunction': case 'FunctionExpression': case 'FunctionDeclaration': return { is: 'function', node };
      case 'ConditionalExpression': { const [, yes, no] = partsOf(node); return this.#either(yes, no); }
      case 'BinaryExpression': return node.getChild('LogicOp') ? this.#either(...partsOf(node)) : null;
      default: return null;
    }
  }
  /** One of them. What is empty says nothing about the others. */
  #either(...nodes: (Node | undefined)[]): Held | null {
    const all = nodes.filter((node) => node !== undefined).filter((node) => !/^(null|undefined|\[\]|\{\})$/.test(this.text(node)));
    return all.length === 0 ? null : common(all.map((node) => this.held(node)));
  }
  #array(node: Node): Held | null {
    const parts = partsOf(node);
    if (node.getChild('Spread')) { const [only, ...rest] = parts; const held = only && rest.length === 0 ? this.held(only) : null; return held?.is === 'list' ? held : { is: 'list', of: null }; }
    return { is: 'several', each: parts.map((part) => this.held(part)) };
  }

  #variable(node: Node): Held | null {
    const name = this.text(node);
    const definition = this.names.find(name, node.from);
    if (definition) return this.heldByDefinition(definition);
    const global = GLOBALS.find((one) => one.name === name);
    if (!global) return null;
    if (global.kind === 'value') return heldBy(global.gives, null);
    return global.kind === 'function' ? { is: 'method', owner: '', member: global, table: null }
      : membersOf(kindOfClass(name)).length > 0 ? { is: 'thing', kind: kindOfClass(name), table: null } : null;
  }
  heldByDefinition(definition: Definition): Held | null {
    const { node } = definition;
    if (node.parent && /^(Function|Class)/.test(node.parent.name)) return isFunction(node.parent) ? this.held(node.parent) : null;
    const later = this.names.usesOf(definition).filter((use) => use.parent?.name === 'AssignmentExpression' && !use.prevSibling && use.nextSibling?.name === 'Equals').map((use) => partAfter(use));
    if (later.length === 0) return this.#given(node);
    const begins = partAfter(node);
    // `let table;` has its value from elsewhere.
    const first = node.nextSibling?.name === 'Equals' && begins && !/^(null|undefined|\[\]|\{\}|''|"")$/.test(this.text(begins)) ? [this.#given(node)] : [];
    return common([...first, ...later.map((value) => value && this.held(value))]);
  }
  /** What a name in a declaration, a pattern, a loop or a list of parameters stands for. */
  #given(node: Node): Held | null {
    const parent = node.parent;
    if (!parent) return null;
    if (parent.name === 'PatternProperty') {
      const from = parent.parent && this.#given(parent.parent);
      const key = parent.getChild('Spread') ? null : keyOf(this.code, parent);
      return from && key !== null ? this.property(from, key) : null;
    }
    if (parent.name === 'ArrayPattern') { const from = this.#given(parent); return from && this.#entry(from, commasBefore(node)); }
    if (parent.name === 'VariableDeclaration') return node.nextSibling?.name === 'Equals' ? this.#valueAt(partAfter(node)) : null;
    if (parent.name === 'ForOfSpec') { const list = this.#valueAt(partAfter(node)); return list && this.#entry(list, null); }
    if (parent.name === 'ParamList') return this.#parameter(parent, commasBefore(node));
    return null;
  }
  /** What the pattern on the left takes apart, for `const { … } = …`. */
  takenApart(pattern: Node): Held | null { return this.#given(pattern); }
  #valueAt(node: Node | null): Held | null { return node && this.held(node); }
  /** The function goes into a call that hands it something we know: `records.map((record) => …)`. */
  #parameter(list: Node, index: number): Held | null {
    const made = list.parent;
    const call = made?.parent?.name === 'ArgList' ? made.parent.parent : null;
    if (!made || call?.name !== 'CallExpression' || argumentsOf(call)[0]?.from !== made.from) return null;
    const called = this.#valueAt(firstPart(call));
    if (called?.is !== 'listMethod') return null;
    if (called.list.is === 'promise') return called.name === 'then' && index === 0 ? called.list.of : null;
    const isSorting = called.name === 'sort' || called.name === 'toSorted';
    if (called.name.startsWith('reduce') ? index === 1 : EACH_ENTRY.has(called.name) && (index === 0 || (index === 1 && isSorting))) return this.#entry(called.list, null);
    return null;
  }

  /** `index` null: any of them. */
  #entry(held: Held, index: number | null): Held | null {
    if (held.is === 'list') return held.of;
    if (held.is !== 'several') return null;
    return index === null ? common(held.each) : held.each[index] ?? null;
  }
  property(held: Held, name: string): Held | null {
    switch (held.is) {
      case 'thing': {
        const member = membersOf(held.kind).find((one) => one.name === name);
        if (!member) return null;
        return member.kind === 'function' ? { is: 'method', owner: held.kind, member, table: held.table } : heldBy(member.gives, held.table);
      }
      case 'object': {
        const property = held.node.getChildren('Property').find((one) => keyOf(this.code, one) === name);
        if (!property) return null;
        const value = valueOfProperty(property);
        if (value) return this.held(value);
        const short = property.firstChild && this.definition(property.firstChild);
        return short && this.heldByDefinition(short);
      }
      case 'list': case 'several': case 'promise': return { is: 'listMethod', name, list: held };
      default: return null;
    }
  }
  #member(node: Node): Held | null {
    const [object, key] = partsOf(node);
    if (!object) return null;
    const held = this.held(object);
    if (!held) return null;
    if (!node.getChild('[')) return key ? this.property(held, this.text(key)) : null;
    const word = this.word(key ?? null);
    if (word !== null) return this.property(held, word);
    const index = key?.name === 'Number' ? Number(this.text(key)) : null;
    return this.#entry(held, index);
  }

  #call(node: Node): Held | null {
    const callee = firstPart(node);
    if (!callee) return null;
    const args = argumentsOf(node);
    if (this.text(callee) === 'Promise.all') return this.#together(args[0]);
    const held = this.held(callee);
    if (held?.is === 'function') return this.#answer(held.node);
    if (held?.is === 'listMethod') return this.#listAnswer(held.name, held.list, args);
    if (held?.is !== 'method') return null;
    if (held.owner === 'Input' && held.member.name === 'config') return { is: 'inputs' };
    if (held.owner !== 'Base' || held.member.name !== 'getTable') return heldBy(held.member.gives, held.table);
    const asked = this.word(args[0] ?? null);
    return { is: 'thing', kind: 'Table', table: asked === null ? null : findNamed(this.world.tables, asked) };
  }
  #listAnswer(name: string, list: Held, args: readonly Node[]): Held | null {
    const answer = (): Held | null => { const given = args[0] ? this.held(args[0]) : null; return given?.is === 'function' ? this.#answer(given.node) : null; };
    if (list.is === 'promise') { if (name !== 'then') return name === 'catch' || name === 'finally' ? list : null; const next = answer();
      return next?.is === 'promise' ? next : { is: 'promise', of: next }; }
    if (ONE_ENTRY.has(name)) return this.#entry(list, null);
    if (SAME_ENTRIES.has(name)) return { is: 'list', of: this.#entry(list, null) };
    if (name === 'map') return { is: 'list', of: answer() };
    if (name === 'flatMap') { const inside = answer(); return { is: 'list', of: inside && this.#entry(inside, null) }; }
    return null;
  }
  #together(list: Node | undefined): Held | null {
    const held = list ? this.held(list) : null;
    const awaited = (one: Held | null): Held | null => (one?.is === 'promise' ? one.of : one);
    if (held?.is === 'several') return { is: 'promise', of: { is: 'several', each: held.each.map(awaited) } };
    return { is: 'promise', of: held?.is === 'list' ? { is: 'list', of: awaited(held.of) } : null };
  }
  /** What a function gives back, if it does so in one place. */
  #answer(made: Node): Held | null {
    const body = made.lastChild;
    if (!body) return null;
    const answers = body.name === 'Block' ? everyChild(body).filter(({ name }) => name === 'ReturnStatement').map(firstPart) : [body];
    const held = answers.length === 1 && answers[0] ? this.held(answers[0]) : null;
    return made.getChild('async') ? { is: 'promise', of: held?.is === 'promise' ? held.of : held } : held;
  }
}
/** In `[a, , b]` the place of b is 2. */
function commasBefore(node: Node): number {
  let count = 0;
  for (let before = node.prevSibling; before; before = before.prevSibling) if (before.name === ',') count += 1;
  return count;
}
