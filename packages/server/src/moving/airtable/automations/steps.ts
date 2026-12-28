import { ENGLISH, phrase, spoken } from '@sharetable/shared';
import type { DraftBranch, DraftStep, Expression, FieldWrite, Id, Said, SimpleStep } from '@sharetable/shared';
import { asValue } from '../../../language/said.ts';
import { at, isLoose, listAt, numberAt, textAt } from '../loose.ts';
import { branchingOf, findingOf } from './conditions.ts';
import { emailOf } from './email.ts';
import { NoCounterpart, openNow, tried } from './names.ts';
import type { Names, Notes } from './names.ts';
import { KEYS_LEFT_OUT, originalOf } from './original.ts';
import { scriptProblemsIn } from './scripts.ts';
import { isOtherwise } from './shape.ts';
import type { NodeThere } from './shape.ts';
import { firstOf } from './triggers.ts';
import { expressionOf, fixedIn, idIn, refOf } from './values.ts';

const LONGEST_DESCRIPTION = 2000;
/** `name`: of the step, as the report calls it. */
type Say = (name: Said, how: 'changed' | 'missing', why: Said, original: unknown, setting?: Said) => void;
type Outputs = Extract<SimpleStep, { type: 'runScript' }>['outputs'];

/** The steps of one level, in their order. A step that nothing here can do is left out and reported. */
export function stepsOf(nodes: readonly NodeThere[], names: Names, say: Say, loops: readonly string[] = []): DraftStep[] {
  return nodes.flatMap((node): DraftStep[] => {
    const notes: Notes = [];
    const step = stepOf(node, names, notes, say, loops);
    const name = node.description.slice(0, 100) || node.type;
    if (!step) { names.know(node.key, { gives: 'nothing' }); say(name, 'missing', phrase('The step “{type}” doesn’t exist here', { type: node.type.slice(0, 60) }), node.whole); return []; }
    for (const { setting, why, original } of notes) say(name, 'changed', openNow(setting, why), original, setting);
    return [{ ...step, description: withNotes(node.description, notes) }];
  });
}
/** The original stands in the note of the step, because that is where somebody finishes it. The base keeps the note, in English like everything that an import writes. */
function withNotes(description: string, notes: Notes): string {
  const open = notes.map(({ setting: said, why, original: there }) => {
    const setting = spoken(said, ENGLISH);
    const { original, leftOut } = originalOf(there, setting);
    // no text
    return `Not taken over: ${setting}. ${spoken(why, ENGLISH)}. ${leftOut ? `${KEYS_LEFT_OUT}. ` : ''}It was: ${JSON.stringify(original) ?? 'nothing'}`;
  });
  return [description, ...open].filter((part) => part !== '').join('\n\n').slice(0, LONGEST_DESCRIPTION);
}

function stepOf(node: NodeThere, names: Names, notes: Notes, say: Say, loops: readonly string[]): DraftStep | null {
  const { key, type, inputs } = node;
  const id = names.stepId(key);
  const table = names.table(idIn(inputs, 'tableId', 'table'));
  const tableId = (): Id<'table'> | null => tried(notes, phrase('table|setting'), inputs, () => { if (!table) throw new NoCounterpart(phrase('The table isn’t there')); return table.id; }) ?? null;
  const recordId = (): Expression | null => {
    const there = firstOf(inputs, 'rowId', 'recordId', 'record');
    return tried(notes, phrase('record|setting'), there, () => { if (there === undefined) throw new NoCounterpart(phrase('Nobody chose a record')); return expressionOf(there, names); }) ?? null;
  };
  switch (type) {
    case 'createRecord': { names.know(key, { gives: 'record', table, step: id }); return { id, type, tableId: tableId(), fields: writtenIn(inputs, names, notes), uniqueBy: [], whenExists: 'addOnly' }; }
    case 'updateRecord': { const step = { id, type, tableId: tableId(), recordId: recordId(), fields: writtenIn(inputs, names, notes) } as const; names.know(key, { gives: 'record', table, step: id }); return step; }
    case 'deleteRecord': { const step = { id, type, tableId: tableId(), recordId: recordId() } as const; names.know(key, { gives: 'record', table, step: id }); return step; }
    case 'findRecords': {
      const step = {
        id, type, tableId: tableId(), limit: Math.min(1000, Math.max(1, Math.trunc(numberAt(inputs, 'maxRecords') ?? numberAt(inputs, 'limit') ?? 1000))),
        by: tried(notes, phrase('conditions|setting'), inputs, () => foundBy(inputs, names)),
      };
      names.know(key, { gives: 'records', table, step: id });
      return step;
    }
    case 'sort': case 'sortList': {
      const list = firstOf(inputs, 'list', 'items', 'records', 'input');
      const step = { id, type: 'sortList' as const, list: tried(notes, phrase('list|setting'), list, () => expressionOf(list, names)), by: tried(notes, phrase('order|setting'), inputs, () => orderIn(inputs, names)) };
      names.know(key, { gives: 'sorted', table: tableBehind(list, names), step: id });
      return step;
    }
    case 'sendEmail': case 'gmailSendEmail': case 'microsoftOutlookSendEmail': { names.know(key, { gives: 'nothing' }); return emailOf(id, inputs, names, notes); }
    case 'customScript': case 'runScript': return scriptOf(node, id, names, notes, say);
    case 'repeatingGroup': {
      const items = at(inputs, 'items') ?? inputs;
      const step = { id, type: 'repeat' as const, items: tried(notes, phrase('list|setting'), items, () => expressionOf(items, names)) };
      const from = tableBehind(items, names);
      names.know(key, { gives: 'item', table: from, isRecord: from !== null, step: id });
      if (loops.length > 0) notes.push({ setting: phrase('place|setting'), why: phrase('A repeating group can’t be inside another one'), original: null });
      const steps = stepsOf(node.nodes, names, say, [...loops, key]);
      names.know(key, { gives: 'values', step: id });
      return { ...step, steps };
    }
    case 'conditionalGroup': {
      const branches = node.branches.map(({ name, description, condition, nodes }, index): DraftBranch => {
        const isLast = index === node.branches.length - 1;
        const when = isOtherwise(condition) && isLast ? null : tried(notes, phrase('conditions of branch {number}', { number: index + 1 }), condition, () => branchingOf(condition, names));
        return { name: name.slice(0, 200), description: description.slice(0, LONGEST_DESCRIPTION), ...(when === undefined ? {} : { when }), steps: stepsOf(nodes, names, say, loops) };
      });
      names.know(key, { gives: 'nothing' });
      return { id, type: 'conditional', branches };
    }
    default: return null;
  }
}

function writtenIn(inputs: unknown, names: Names, notes: Notes): Record<Id<'field'>, FieldWrite> {
  const fields = firstOf(inputs, 'fields', 'cellValuesByFieldId', 'fieldValues');
  if (fields === undefined) return {};
  if (!isLoose(fields) || at(fields, '$ref') !== undefined) { notes.push({ setting: phrase('fields|setting'), why: phrase('This program doesn’t know this form of a value'), original: fields }); return {}; }
  return Object.fromEntries(Object.entries(fields).flatMap(([id, value]): [Id<'field'>, FieldWrite][] => {
    const write = tried(notes, phrase('field {name}', { name: names.field(id)?.there.name ?? id }), value, () => {
      const field = names.field(id);
      if (!field) throw new NoCounterpart(phrase('The field isn’t there'));
      return [field.field.id, expressionOf(value, names)] as [Id<'field'>, FieldWrite];
    });
    return write ? [write] : [];
  }));
}
function foundBy(inputs: unknown, names: Names): Extract<SimpleStep, { type: 'findRecords' }>['by'] {
  const there = idIn(inputs, 'viewId', 'view');
  const conditions = firstOf(inputs, 'filter', 'filters', 'conditions', 'condition');
  if (there !== undefined && conditions === undefined) { const viewId = names.view(there); if (!viewId) throw new NoCounterpart(phrase('The view isn’t there')); return { kind: 'view', viewId }; }
  // No condition at all finds every record, so only what is surely empty is taken for that.
  return { kind: 'conditions', filter: findingOf(conditions ?? [], names) };
}
function orderIn(inputs: unknown, names: Names): Extract<SimpleStep, { type: 'sortList' }>['by'] {
  const there = fixedIn(firstOf(inputs, 'sorts', 'sort', 'by', 'sortBy'));
  const all = (Array.isArray(there) ? there : [there]).map((one) => {
    const path = Array.isArray(at(one, 'path')) ? listAt(one, 'path').filter((part) => typeof part === 'string') : [];
    const field = names.field(textAt(one, 'fieldId')) ?? names.field(textAt(one, 'columnId')) ?? names.field(path.at(-1));
    if (!field) throw new NoCounterpart(phrase('This program can’t read what the list was sorted by'));
    return { path: ['cells', field.field.id], direction: /^desc/i.test(textAt(one, 'direction') ?? '') ? 'desc' as const : 'asc' as const };
  });
  return all;
}
/** Of which table the records of a list are. null: it is another list. */
function tableBehind(list: unknown, names: Names): ReturnType<Names['table']> {
  try {
    const { source } = refOf(list, names);
    return source.gives === 'records' || source.gives === 'sorted' ? source.table : null;
  } catch (error) { if (error instanceof NoCounterpart) return null; throw error; }
}

const OUTPUTS: Readonly<Record<string, Outputs[number]['type']>> = { string: 'string', text: 'string', number: 'number', boolean: 'boolean', checkbox: 'boolean', list: 'list', array: 'list', object: 'object', json: 'object' };
function scriptOf({ key, description, inputs, whole }: NodeThere, id: Id<'step'>, names: Names, notes: Notes, say: Say): DraftStep {
  const code = [at(inputs, 'code'), at(inputs, 'script'), at(inputs, 'scriptText'), at(inputs, 'source')].map((one) => fixedIn(one)).find((one) => typeof one === 'string');
  const own = firstOf(inputs, 'inputVariables', 'inputs', 'input', 'variables');
  const pairs = Array.isArray(own) ? own.map((one): [string, unknown] => [textAt(one, 'name') ?? textAt(one, 'key') ?? '', at(one, 'value')]) : Object.entries(isLoose(own) ? own : {});
  const values = Object.fromEntries(pairs.flatMap(([name, value]): [string, Expression][] => {
    const made = tried(notes, phrase('input {name}', { name }), value, () => {
      if (!/^[A-Za-z_$][\w$]*$/.test(name) || name === '__proto__') throw new NoCounterpart(phrase('This name can’t be used for an input'));
      return expressionOf(value, names);
    });
    return made === undefined ? [] : [[name, made]];
  }));
  const outputs = listAt(whole, 'outputSchema').flatMap((one): Outputs => {
    const [name, type] = [textAt(one, 'name'), OUTPUTS[textAt(one, 'type') ?? '']];
    return name === undefined || name === '' ? [] : [{ name: name.slice(0, 255), type: type ?? 'object' }];
  });
  const secrets = at(whole, 'secrets');
  if (typeof code !== 'string') notes.push({ setting: phrase('code|setting'), why: phrase('Airtable didn’t give the code'), original: null });
  else for (const { line, why } of scriptProblemsIn(code)) say(description.slice(0, 100) || phrase('Script', {}), 'changed', phrase('Line {line} of the script {why}', { line: String(line), why: asValue(why) }), undefined);
  names.know(key, { gives: 'values', step: id });
  const secretNames = Object.keys(isLoose(secrets) ? secrets : {}).map((name) => name.slice(0, 100)).slice(0, 50);
  return { id, type: 'runScript', code: typeof code === 'string' ? code.slice(0, 500_000) : null, inputs: values, secretNames, outputs: outputs.slice(0, 100) };
}
