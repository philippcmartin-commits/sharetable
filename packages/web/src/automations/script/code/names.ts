import { everyChild, textOf } from './nodes.ts';
import type { Node, Tree } from './nodes.ts';

/** A name that the code introduces, and the part of the code in which it counts. */
export interface Definition { name: string; node: Node; from: number; to: number }
const BLOCKS = /^(Script|Block|ForStatement|SwitchBody|CatchClause|ClassBody)$/;
const FUNCTIONS = /^(ArrowFunction|FunctionExpression|FunctionDeclaration|MethodDeclaration)$/;

/** Which name means what, by the rules of the language: the innermost block that introduces it counts. */
export class Names {
  readonly #definitions = new Map<string, Definition[]>();
  readonly #uses = new Map<string, Node[]>();
  /** The uses by what they mean, for each name that was asked for. */ readonly #sorted = new Map<string, Map<Definition, Node[]>>();
  constructor(tree: Tree, code: string) {
    tree.iterate({ enter: (cursor) => {
      const isShort = cursor.name === 'PropertyDefinition' && cursor.node.parent?.name === 'Property' && !cursor.node.nextSibling;
      if (cursor.name === 'VariableName' || isShort) push(this.#uses, textOf(code, cursor), cursor.node);
      if (cursor.name !== 'VariableDefinition') return;
      const { node } = cursor;
      const name = textOf(code, node);
      push(this.#definitions, name, { name, node, ...reachOf(node) });
    } });
  }
  find(name: string, at: number): Definition | null {
    let best: Definition | null = null;
    for (const one of this.#definitions.get(name) ?? []) if (one.from <= at && at <= one.to && (!best || one.to - one.from < best.to - best.from)) best = one;
    return best;
  }
  /** Every place that uses exactly this one, also `{ name }` in an object. */
  usesOf(definition: Definition): readonly Node[] {
    let all = this.#sorted.get(definition.name);
    if (!all) {
      all = new Map();
      for (const use of this.#uses.get(definition.name) ?? []) { const meant = this.find(definition.name, use.from); if (meant) push(all, meant, use); }
      this.#sorted.set(definition.name, all);
    }
    return all.get(definition) ?? [];
  }
}
function push<K, T>(map: Map<K, T[]>, key: K, value: T): void { const all = map.get(key); if (all) all.push(value); else map.set(key, [value]); }
function reachOf(node: Node): { from: number; to: number } {
  const parent = node.parent;
  // The name of a function or a class counts around it.
  let at: Node | null = parent && /^(FunctionDeclaration|ClassDeclaration)$/.test(parent.name) ? parent.parent : parent;
  let isVar = false;
  for (; at; at = at.parent) {
    if (at.name === 'VariableDeclaration') isVar = everyChild(at)[0]?.name === 'var';
    if (at.name === 'Script' || FUNCTIONS.test(at.name) || (!isVar && BLOCKS.test(at.name))) return { from: at.from, to: at.to };
  }
  return { from: 0, to: Infinity };
}
