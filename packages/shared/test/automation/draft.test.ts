import { describe, expect, it } from 'vitest';
import { EMPTY_DRAFT, automationDraftSchema, newId, readDraft } from '../../src/index.ts';
import type { AutomationDraft, StepCondition } from '../../src/index.ts';

const [tableId, fieldId, update, group, inner, loop] = [newId('table'), newId('field'), newId('step'), newId('step'), newId('step'), newId('step')];
const isOne: StepCondition = { left: { k: 'ref', from: 'trigger', path: ['id'] }, operator: 'isNotEmpty' };
const full: AutomationDraft = {
  trigger: { type: 'recordCreated', tableId },
  steps: [
    { id: update, type: 'updateRecord', description: '', tableId, recordId: { k: 'ref', from: 'trigger', path: ['id'] }, fields: { [fieldId]: { k: 'value', value: 'Open' } } },
    { id: group, type: 'conditional', branches: [{ name: 'Yes', description: '', when: { match: 'all', items: [isOne] }, steps: [{ id: inner, type: 'deleteRecord', tableId, recordId: { k: 'ref', from: update, path: ['id'] } }] }, { when: null, steps: [] }] },
  ],
};
const problems = (draft: AutomationDraft) => { const read = readDraft(draft); return 'problems' in read ? read.problems.map(({ stepId, message }) => [stepId, message]) : 'complete'; };

describe('a draft', () => {
  it('can have gaps and is read when it is complete', () => {
    expect(automationDraftSchema.parse(structuredClone(full))).toEqual(full);
    expect(automationDraftSchema.parse(structuredClone(EMPTY_DRAFT))).toEqual(EMPTY_DRAFT);
    expect(problems(full)).toBe('complete');
  });
  it('says what is missing and where, once', () => {
    expect(problems(EMPTY_DRAFT)).toEqual([[null, 'Choose what starts it']]);
    expect(problems({ trigger: { type: 'recordEntersView', tableId }, steps: [{ id: update, type: 'updateRecord' }] })).toEqual([[null, 'Choose a view'], [update, 'Choose a table'], [update, 'Choose which record'], [update, 'This setting is not complete']]);
  });
  it('finds the step inside of groups', () => {
    const draft = structuredClone(full);
    const conditional = draft.steps[1];
    if (conditional?.type !== 'conditional') throw new Error('no group');
    conditional.branches[0] = { name: 'Yes', description: '', steps: [{ id: inner, type: 'repeat', steps: [{ id: loop, type: 'deleteRecord', tableId }] }] };
    expect(problems(draft)).toEqual([[group, 'Add at least one condition'], [inner, 'Choose the list to go through'], [loop, 'Choose which record']]);
  });
  it('names a step that uses something which does not run before it', () => {
    const draft = structuredClone(full);
    draft.steps.reverse();
    expect(problems(draft)).toEqual([[group, 'A group must be the last step of its level'], [inner, 'Uses a value from a step that does not run before it']]);
  });
  it('is refused with a wrong shape or when it is nested without end', () => {
    const refused = (draft: unknown) => !automationDraftSchema.safeParse(draft).success;
    let deep: unknown = 1;
    for (let level = 0; level < 200_000; level += 1) deep = [deep];
    expect([
      refused({ ...full, steps: [{ id: 'x', type: 'updateRecord' }] }), refused({ ...full, steps: [{ id: update, type: 'sendFax' }] }), refused({ ...full, trigger: { type: 'webhook' } }),
      refused({ ...full, steps: [{ id: update, type: 'updateRecord', steps: [] }] }), refused({ ...full, steps: [{ id: update, type: 'repeat' }] }), refused({ trigger: { type: null, deep }, steps: [] }),
    ]).toEqual(Array(6).fill(true));
  });
});
