import { describe, expect, it } from 'vitest';
import { newId } from '@sharetable/shared';
import type { Field, Id } from '@sharetable/shared';
import { formulaValueOf, typeInfoOf } from '../../src/data/calculation/values.ts';
import { buildGraph, needsOf } from '../../src/data/calculation/dependencies.ts';
import { roundsOf } from '../../src/data/calculation/slices.ts';
import type { Need } from '../../src/data/calculation/dependencies.ts';
import { FormulaDate, FormulaError } from '../../src/formula/values.ts';
import { clientLink, clients, context, field, options, people, select, tags } from './sample.ts';

const lookupOf = (target: Field) => field('lookup', { linkFieldId: clientLink.id, targetFieldId: target.id, filter: null });
const day = field('date', { format: 'iso' });
const box = field('checkbox');

describe('a cell inside a formula', () => {
  it('has names instead of IDs and a known type', () => {
    const c = context([select, day, box]);
    expect(formulaValueOf(select, options.open, c)).toBe('Open');
    expect(formulaValueOf(tags, [options.open, options.late], c)).toEqual(['Open', 'Late, very']);
    expect(formulaValueOf(clientLink, [clients.acme], c)).toEqual(['Acme']);
    expect(formulaValueOf(field('singleUser'), people.ada, c)).toBe('Ada');
    expect(formulaValueOf(day, '2026-12-25', c)).toEqual(new FormulaDate(Date.parse('2026-12-25'), false));
    expect(formulaValueOf(lookupOf(day), [{ recordId: clients.acme, value: '2026-12-25' }], c)).toEqual([new FormulaDate(Date.parse('2026-12-25'), false)]);
    expect(formulaValueOf(box, null, c)).toBe(false);
    expect(formulaValueOf(field('count', {}), null, c)).toBe(0);
    expect([formulaValueOf(tags, null, c), formulaValueOf(select, null, c)]).toEqual([[], null]);
    expect([typeInfoOf(select, c), typeInfoOf(tags, c), typeInfoOf(lookupOf(day), c), typeInfoOf(field('formula', { result: 'list' }), c), typeInfoOf(lookupOf(field('text')), c)])
      .toEqual([{ type: 'text' }, { type: 'list', items: 'text' }, { type: 'list', items: 'date' }, { type: 'list', items: 'text' }, { type: 'list', items: 'blank' }]);
  });
  it('passes errors on', () => {
    const broken = { error: 'DIV_ZERO', message: 'x' } as const;
    expect(() => formulaValueOf(field('formula', { result: 'number' }), broken, context([]))).toThrow(FormulaError);
    expect(() => formulaValueOf(lookupOf(day), [{ recordId: clients.acme, value: broken }], context([day]))).toThrow(FormulaError);
  });
});

describe('the order of calculation', () => {
  const [a, b, c, d] = [newId('field'), newId('field'), newId('field'), newId('field')];
  const graph = (entries: [Id<'field'>, Id<'field'>[]][]) => buildGraph(new Map(entries.map(([id, needs]) => [id, needs.map((fieldId): Need => ({ fieldId, through: null }))])));
  it('puts needed fields first', () => {
    const { order, circular, neededBy } = graph([[d, [c, b]], [c, [a, a]], [b, [a]], [a, []]]);
    expect(order).toHaveLength(4);
    for (const [needed, user] of [[a, b], [a, c], [b, d], [c, d]] as const) expect(order.indexOf(needed)).toBeLessThan(order.indexOf(user));
    expect(circular.size).toBe(0);
    expect(neededBy.get(b)).toEqual([{ fieldId: d, through: null }]);
  });
  it('names exactly the fields on a circle', () => {
    expect(graph([[a, [b]], [b, [a]], [c, [b]], [d, []]]).circular).toEqual(new Set([a, b]));
    expect(graph([[a, [a]]]).circular).toEqual(new Set([a]));
  });
  it('ignores needs that no longer exist', () => expect(graph([[a, [newId('field')]]]).order).toEqual([a]));
  it('knows what each type needs, a link the name of the other record', () => {
    const primary = newId('field');
    const target = newId('field');
    const inFilter = newId('field');
    const filter = { match: 'all', items: [{ fieldId: inFilter, operator: 'isNotEmpty' }] };
    const through = clientLink.id;
    const needs = (one: Field, used: Id<'field'>[] = []) => needsOf(one, new Set(used), () => primary);
    expect(needs(clientLink)).toEqual([{ fieldId: primary, through }]);
    expect(needs(field('rollup', { linkFieldId: through, targetFieldId: target, filter }))).toEqual([{ fieldId: through, through: null }, { fieldId: target, through }, { fieldId: inFilter, through }]);
    expect(needs(field('count', { linkFieldId: through, filter: null }))).toEqual([{ fieldId: through, through: null }]);
    expect(needs(field('formula', {}), [target])).toEqual([{ fieldId: target, through: null }]);
    expect(needs(field('text'))).toEqual([]);
  });
  it('works out a whole base in rounds, each after what it needs from other records', () => {
    let state = 11;
    const random = (max: number): number => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return Math.floor((state / 2 ** 32) * max); };
    const tables = [newId('table'), newId('table'), newId('table')];
    for (let round = 0; round < 200; round += 1) {
      const fields = Array.from({ length: 20 }, () => ({ id: newId('field'), tableId: tables[random(3)]!, isPlain: random(4) === 0 }));
      const needs = new Map(fields.map((one, index) => [one.id, fields.slice(0, index).filter(() => random(4) === 0).map((other): Need => ({ fieldId: other.id, through: other.tableId === one.tableId && random(2) === 0 ? null : clientLink.id }))]));
      const graph = buildGraph(needs);
      const rounds = roundsOf({ graph, order: graph.order }, (id) => { const found = fields.find((one) => one.id === id)!; return found.isPlain ? null : found.tableId; });
      const place = new Map(rounds.flatMap(({ fieldIds }, at) => fieldIds.map((id, index) => [id, { at, index }] as const)));
      expect(place.size).toBe(fields.filter((one) => !one.isPlain).length);
      for (const [id, list] of needs) for (const { fieldId, through } of list) {
        const [mine, needed] = [place.get(id), place.get(fieldId)];
        if (!mine || !needed) continue;
        expect(needed.at < mine.at || (through === null && needed.at === mine.at && needed.index < mine.index)).toBe(true);
      }
      for (const { tableId, fieldIds } of rounds) for (const id of fieldIds) expect(fields.find((one) => one.id === id)?.tableId).toBe(tableId);
    }
  });
});
