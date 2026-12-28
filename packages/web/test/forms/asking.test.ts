import { describe, expect, it } from 'vitest';
import { newId } from '@sharetable/shared';
import { formCases } from '../../../shared/test/formCases.ts';
import type { Key, Things } from '../../../shared/test/formCases.ts';
import type { Answer } from '../../src/forms/fill/answers.ts';
import { askedNow, problemsIn } from '../../src/forms/fill/asking.ts';
import { formOf, options, question } from './questions.ts';

const TYPES = { name: 'text', notes: 'longText', hours: 'number', status: 'singleSelect', tags: 'multiSelect', ready: 'checkbox', due: 'date', stars: 'rating', project: 'link' } as const;
const things: Things = { fields: Object.fromEntries(Object.keys(TYPES).map((key) => [key, newId('field')])) as Things['fields'], ...options, north: newId('record'), south: newId('record') };
const names = new Map([[things.north, 'Quay north'], [things.south, 'Quay south']]);
/** As somebody would have put it in. */
function written(key: Key, value: unknown): Answer {
  switch (key) {
    case 'name': case 'notes': case 'hours': return { as: 'text', text: String(value) };
    case 'ready': return { as: 'tick', isOn: value === true };
    case 'stars': return { as: 'stars', stars: Number(value) };
    case 'due': return { as: 'day', day: String(value), time: '', isHalf: false };
    default: return { as: 'chosen', chosen: [value].flat().map((id) => ({ id: String(id), name: names.get(String(id)) ?? '' })) };
  }
}

describe('the app asks what the server asks', () => {
  it.each(formCases(things).map((one) => [one.about, one] as const))('%s', (_, { questions, answers, kept }) => {
    const form = formOf(questions.map(({ key, showIf }) => question(TYPES[key], { fieldId: things.fields[key], showIf: showIf ?? null })));
    const { cells } = askedNow(form, new Map(Object.entries(answers).map(([key, value]) => [things.fields[key as Key], written(key as Key, value)])), 0);
    expect(cells).toEqual(Object.fromEntries(kept.map((key) => [things.fields[key], answers[key]])));
  });
});

describe('questions with conditions', () => {
  it('about a file go by its name, once it has arrived', () => {
    const files = question('attachment');
    const why = question('text', { showIf: { match: 'all', items: [{ fieldId: files.fieldId, operator: 'fileNameContains', value: 'plan' }] } });
    const asked = (id: string | null) => askedNow(formOf([files, why]), new Map([[files.fieldId, { as: 'files', files: [{ key: 'a', name: 'The Plan.pdf', size: 1, type: 'application/pdf', id, share: 1, problem: null }] }]]), 0).asked.length;
    expect([asked(null), asked('att1')]).toEqual([1, 2]);
  });
  it('take what can\'t be read yet as empty', () => {
    const hours = question('number');
    const why = question('text', { showIf: { match: 'all', items: [{ fieldId: hours.fieldId, operator: 'isEmpty' }] } });
    expect(askedNow(formOf([hours, why]), new Map([[hours.fieldId, { as: 'text', text: 'about 3' }]]), 0).asked).toHaveLength(2);
  });
});

describe('problems', () => {
  it('stand at the questions that are asked, in their order', () => {
    const [name, hours, ready] = [question('text', { required: true }), question('number'), question('checkbox', { required: true })];
    const answers = new Map<string, Answer>([[hours.fieldId, { as: 'text', text: 'x' }]]);
    expect([...problemsIn([name, hours, ready], answers, 'UTC')]).toEqual([[name.fieldId, 'This question needs an answer'], [hours.fieldId, 'This is not a number'], [ready.fieldId, 'This question needs an answer']]);
    expect(problemsIn([hours], new Map([[hours.fieldId, { as: 'text', text: '0' }]]), 'UTC').size).toBe(0);
  });
});
