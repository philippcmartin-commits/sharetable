import { isId, phrase, phraseCount } from '@sharetable/shared';
import type { CellError, Id, ResultType, Scalar } from '@sharetable/shared';
import { dayOf } from '../time/zones.ts';
import { calculate, finite } from './operators.ts';
import { parseFormula } from './parse.ts';
import type { FormulaNode } from './parse.ts';
import { RECORD_FUNCTIONS } from './functions/record.ts';
import { FormulaSyntaxError } from './tokens.ts';
import type { FormulaFunction, StaticType } from './functionTypes.ts';
import { FormulaDate, FormulaError, PATTERN_WORK, flatten, instantOf, isBlank, toBoolean, toDate, toNumber, toText } from './values.ts';
import type { FormulaEnv, FormulaValue } from './values.ts';

/** `items`: type of the entries, for a list. MAX(values) over dates is a date only because of this. */
export interface TypeInfo { type: StaticType; items?: StaticType }
/** The record a formula is calculated for. */
export interface FormulaRow {
  recordId: string; createdMs: number;
  value(fieldId: Id<'field'>): FormulaValue;
  /** Last direct edit, of these fields or of any (null). */ modifiedMs(fieldIds: readonly Id<'field'>[] | null): number | null;
  /** Rollups only: the values from the linked records. */ values?: FormulaValue[];
}
interface CompileOptions {
  /** The stored text only holds IDs. undefined: unknown field. */ field(id: Id<'field'>): TypeInfo | undefined;
  functions: ReadonlyMap<string, FormulaFunction>;
  /** Set for a rollup: type of the values. It then knows the word "values" and no fields. */ values?: TypeInfo;
}
export interface CompiledFormula {
  /** Fields whose value it reads. */ fieldIds: ReadonlySet<Id<'field'>>;
  /** Fields whose time of change it reads, without needing their value. */ modifiedOf: ReadonlySet<Id<'field'>> | 'any' | null;
  result: ResultType;
  /** Changes without an edit: every day or all the time. */ clock: 'day' | 'now' | null;
  /** What is stored in the cell. Never throws a FormulaError; that becomes a CellError. */ evaluate(row: FormulaRow, env: FormulaEnv): Scalar | Scalar[] | CellError | null;
}
type Run = (row: FormulaRow, env: FormulaEnv) => FormulaValue;
interface Part { run: Run; info: TypeInfo }

export function compileFormula(stored: string, options: CompileOptions): CompiledFormula {
  const fieldIds = new Set<Id<'field'>>();
  let modifiedOf: Set<Id<'field'>> | 'any' | null = null;
  let clock: CompiledFormula['clock'] = null;

  function compile(node: FormulaNode): Part {
    switch (node.kind) {
      case 'number': return { run: () => node.value, info: { type: 'number' } };
      case 'text': return { run: () => node.value, info: { type: node.value === '' ? 'blank' : 'text' } };
      case 'negative': { const inner = compile(node.value); return { run: (row, env) => finite(-toNumber(inner.run(row, env))), info: { type: 'number' } }; }
      case 'binary': {
        const left = compile(node.left);
        const right = compile(node.right);
        const type = node.operator === '&' ? 'text' : '+-*/'.includes(node.operator) ? 'number' : 'checkbox';
        return { run: (row, env) => calculate(node.operator, left.run(row, env), right.run(row, env), env), info: { type } };
      }
      case 'field': return compileField(node);
      case 'call': return compileCall(node);
    }
  }
  function compileField(node: Extract<FormulaNode, { kind: 'field' }>): Part {
    if (options.values) {
      if (node.name.toLowerCase() === 'values') return { run: (row) => row.values ?? [], info: options.values };
      throw new FormulaSyntaxError(phrase('A rollup only knows the word "values"'), node.start);
    }
    const info = isId('field', node.name) ? options.field(node.name) : undefined;
    if (!isId('field', node.name) || !info) throw new FormulaSyntaxError(phrase('There is no field with this name'), node.start);
    const id = node.name;
    fieldIds.add(id);
    return { run: (row) => row.value(id), info };
  }
  function compileCall(node: Extract<FormulaNode, { kind: 'call' }>): Part {
    const own = aboutRecord(node);
    if (own) return own;
    const definition = options.functions.get(node.name);
    if (!definition) throw new FormulaSyntaxError(phrase('There is no function {name}', { name: node.name }), node.start);
    const { minArgs, maxArgs, run, runLazy } = definition;
    if (node.args.length < minArgs) throw new FormulaSyntaxError(phraseCount(minArgs, '{name} needs a value', '{name} needs at least {count} values', { name: node.name }), node.start);
    if (maxArgs !== null && node.args.length > maxArgs) throw new FormulaSyntaxError(phraseCount(maxArgs, '{name} takes at most {count} value', '{name} takes at most {count} values', { name: node.name }), node.start);
    if (definition.clock) clock = definition.clock === 'now' || clock === 'now' ? 'now' : 'day';
    const parts = node.args.map(compile);
    const info = resultOf(definition, parts.map((part) => part.info));
    if (runLazy) return { info, run: (row, env) => runLazy(parts.map((part) => () => part.run(row, env)), env) };
    if (!run) throw new Error(`${node.name} has no implementation`);
    return { info, run: (row, env) => run(parts.map((part) => part.run(row, env)), env) };
  }
  /** Functions that ask about the record itself, not about values. */
  function aboutRecord(node: Extract<FormulaNode, { kind: 'call' }>): Part | null {
    if (options.values || !RECORD_FUNCTIONS.some((one) => one.name === node.name)) return null;
    if (node.name !== 'LAST_MODIFIED_TIME') {
      if (node.args.length > 0) throw new FormulaSyntaxError(phrase('{name} takes no values', { name: node.name }), node.start);
      return node.name === 'RECORD_ID' ? { run: (row) => row.recordId, info: { type: 'text' } } : { run: (row) => new FormulaDate(row.createdMs, true), info: { type: 'dateTime' } };
    }
    const watched = node.args.map((arg) => {
      if (arg.kind !== 'field') throw new FormulaSyntaxError(phrase('{name} only takes fields', { name: node.name }), node.start);
      if (!isId('field', arg.name) || !options.field(arg.name)) throw new FormulaSyntaxError(phrase('There is no field with this name'), arg.start);
      return arg.name;
    });
    modifiedOf = watched.length === 0 || modifiedOf === 'any' ? 'any' : new Set([...(modifiedOf ?? []), ...watched]);
    return { info: { type: 'dateTime' }, run: (row) => { const at = row.modifiedMs(watched.length > 0 ? watched : null); return at === null ? null : new FormulaDate(at, true); } };
  }

  const root = compile(parseFormula(stored));
  const result = root.info.type === 'blank' ? 'text' : root.info.type;
  return {
    fieldIds, modifiedOf, clock, result,
    evaluate(row, given) {
      const env = { ...given, patternWork: { left: PATTERN_WORK } };
      try { return toCell(root.run(row, env), result, env); } catch (error) {
        if (error instanceof FormulaError) return { error: error.code, message: error.message };
        throw error;
      }
    },
  };
}

/** Blanks fit everything, a day fits a time, everything else that differs becomes text. */
function commonType(types: readonly StaticType[]): StaticType {
  const real = [...new Set(types.filter((type) => type !== 'blank'))];
  if (real.length === 0) return 'blank';
  if (real.length === 1) return real[0] ?? 'blank';
  return real.every((type) => type === 'date' || type === 'dateTime') ? 'dateTime' : 'text';
}
function resultOf(definition: FormulaFunction, args: readonly TypeInfo[]): TypeInfo {
  const itemType = (info: TypeInfo): StaticType => (info.type === 'list' ? info.items ?? 'text' : info.type);
  const from = args.filter((_, at) => definition.isResult?.(at, args.length) ?? true);
  switch (definition.result) {
    case 'arguments': { const type = commonType(from.map((info) => info.type)); return type === 'list' ? { type, items: commonType(from.map(itemType)) } : { type }; }
    case 'items': { const type = commonType(from.map(itemType)); return { type: type === 'date' || type === 'dateTime' ? type : 'number' }; }
    case 'list': return { type: 'list', items: commonType(from.map(itemType)) };
    default: return { type: definition.result };
  }
}

/** Gives the value the shape that belongs to the result type, so a field never mixes numbers and texts. */
function toCell(value: FormulaValue, result: ResultType, env: FormulaEnv): Scalar | Scalar[] | null {
  if (result === 'checkbox') return toBoolean(value);
  if (isBlank(value)) return null;
  if (result === 'number') return finite(toNumber(value));
  if (result === 'text') return toText(value);
  if (result === 'list') {
    const items = flatten([value]).filter((item) => !isBlank(item)).map((item) => (item instanceof FormulaDate ? toText(item) : item) as Scalar);
    return items.length > 0 ? items : null;
  }
  const date = toDate(value);
  if (!date) return null;
  if (result === 'dateTime') return new Date(instantOf(date, env)).toISOString();
  return date.hasTime ? dayOf(date.ms, date.zone ?? env.timeZone) : toText(date);
}
