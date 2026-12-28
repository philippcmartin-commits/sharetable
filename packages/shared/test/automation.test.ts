import { describe, expect, it } from 'vitest';
import { automationDefinitionSchema, findStructureProblems, newId, stepSchema, triggerSchema } from '@sharetable/shared';
import type { Step } from '@sharetable/shared';

const tableId = newId('table');
const hours = newId('field');
const find = (id = newId('step')): Step => ({ id, description: '', type: 'findRecords', tableId, limit: 1, by: { kind: 'view', viewId: newId('view') } });
const update = (recordId: Extract<Step, { type: 'updateRecord' }>['recordId']): Step =>
  ({ id: newId('step'), description: '', type: 'updateRecord', tableId, recordId, fields: { [hours]: { k: 'value', value: null } } });
const messages = (steps: Step[]) => findStructureProblems(steps, 'recordCreated').map((problem) => problem.message);

describe('structure of an automation', () => {
  it('accepts find, then for each record, then branches (test F of the brief)', () => {
    const found = find();
    const loop = newId('step');
    const steps: Step[] = [found, {
      id: loop, description: '', type: 'repeat', items: { k: 'ref', from: found.id, path: ['records'] },
      steps: [{
        id: newId('step'), description: '', type: 'conditional',
        branches: [
          { name: 'low', description: '', when: { match: 'all', items: [{ left: { k: 'item', loop, path: ['cells', hours] }, operator: 'lt', value: 0.5 }] }, steps: [update({ k: 'item', loop, path: ['id'] })] },
          { name: 'other', description: '', when: null, steps: [] },
        ],
      }],
    }];
    expect(messages(steps)).toEqual([]);
    const trigger = { type: 'schedule', missed: 'runOnceLate', schedule: { every: 'weeks', step: 1, start: '2026-01-05T06:00:00Z', weekdays: [1, 2, 3, 4, 5], times: [{ hour: 6, minute: 0 }], timeZone: 'UTC' } };
    expect(automationDefinitionSchema.safeParse({ trigger, steps }).error).toBeUndefined();
  });
  it('refuses steps after a group, nested loops and an "else" that is not last', () => {
    const loop = (steps: Step[]): Step => ({ id: newId('step'), description: '', type: 'repeat', items: { k: 'value', value: [] }, steps });
    expect(messages([loop([]), find()])).toEqual(['A group must be the last step of its level']);
    expect(messages([loop([loop([])])])).toEqual(['A repeating group cannot be inside another one']);
    const branch = { name: '', description: '', when: null, steps: [] };
    expect(messages([{ id: newId('step'), description: '', type: 'conditional', branches: [branch, branch] }])).toEqual(['Only the last branch can be "else"']);
  });
  it('refuses values a step does not return', () => {
    const removed: Step = { id: newId('step'), description: '', type: 'deleteRecord', tableId, recordId: { k: 'ref', from: 'trigger', path: ['id'] } };
    expect(messages([removed, update({ k: 'ref', from: removed.id, path: ['records'] })])).toEqual(['Uses "records", which that step does not return']);
    expect(messages([update({ k: 'ref', from: 'trigger', path: ['schedule'] })])).toHaveLength(1);
  });
  it('can add to a link and needs values for the unique key (test E of the brief)', () => {
    const month = newId('field');
    const entries = newId('field');
    const step = { id: newId('step'), type: 'createRecord', tableId, uniqueBy: [month], fields: {
      [month]: { k: 'value', value: 'December 2026' }, [entries]: { add: { k: 'ref', from: 'trigger', path: ['id'] } },
    } };
    expect(stepSchema.safeParse(step).data).toMatchObject({ whenExists: 'addOnly' });
    expect(stepSchema.safeParse({ ...step, uniqueBy: [entries] }).success).toBe(false);
    expect(stepSchema.safeParse({ ...step, uniqueBy: [newId('field')] }).success).toBe(false);
  });
  it('refuses a trigger that would match everything or that asks for a current user', () => {
    const trigger = (items: unknown[]) => triggerSchema.safeParse({ type: 'recordMatches', tableId, filter: { match: 'any', items } }).success;
    expect(trigger([{ fieldId: hours, operator: 'gt', value: 1 }])).toBe(true);
    expect(trigger([])).toBe(false);
    expect(trigger([{ fieldId: hours, operator: 'gt', value: 1 }, { match: 'all', items: [] }])).toBe(false);
    expect(trigger([{ fieldId: hours, operator: 'is', value: { actor: 'currentUser' } }])).toBe(false);
  });
  it('refuses values from later steps, from another branch and from outside the loop', () => {
    const later = find();
    expect(messages([update({ k: 'ref', from: later.id, path: [] }), later])).toHaveLength(1);
    const inside = find();
    const steps: Step[] = [{ id: newId('step'), description: '', type: 'conditional', branches: [
      { name: '', description: '', when: { match: 'all', items: [{ left: { k: 'value', value: 1 }, operator: 'is', value: 1 }] }, steps: [inside] },
      { name: '', description: '', when: null, steps: [update({ k: 'ref', from: inside.id, path: ['records'] })] },
    ] }];
    expect(messages(steps)).toHaveLength(1);
    expect(messages([update({ k: 'item', loop: newId('step'), path: ['id'] })])).toEqual(['Uses the current item outside its repeating group']);
  });
});
