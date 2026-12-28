import { describe, expect, it, vi } from 'vitest';
import { newId } from '@sharetable/shared';
import type { FormQuestion } from '@sharetable/shared';
import { firstAnswer, readAnswer } from '../../src/forms/fill/answers.ts';
import type { AddedFile, Answer } from '../../src/forms/fill/answers.ts';
import { filledFrom, textsIn } from '../../src/forms/fill/prefill.ts';
import { options, question } from './questions.ts';

const zone = 'Europe/Berlin';
const text = (value: string): Answer => ({ as: 'text', text: value });
const day = (date: string, time = '', isHalf = false): Answer => ({ as: 'day', day: date, time, isHalf });

describe('reading what is written', () => {
  it.each<[string, FormQuestion, Answer, unknown]>([
    ['text as it is, also blanks', question('text'), text(' a '), ' a '], ['nothing', question('text'), text(''), null],
    ['a number with a comma', question('number'), text('2,5'), 2.5], ['money with its sign', question('currency'), text('€ 1,200.50'), 1200.5], ['percent', question('percent'), text('25'), 0.25],
    ['a duration in minutes', question('duration'), text('1:30'), 5400], ['zero', question('number'), text('0'), 0], ['no tick', question('checkbox'), { as: 'tick', isOn: false }, null],
    ['no stars', question('rating'), { as: 'stars', stars: 0 }, null], ['one option', question('singleSelect'), { as: 'chosen', chosen: [{ id: options.open, name: 'Open' }] }, options.open],
    ['several options', question('multiSelect'), { as: 'chosen', chosen: [{ id: options.red, name: 'Red' }] }, [options.red]], ['no option', question('multiSelect'), { as: 'chosen', chosen: [] }, null],
    ['a day', question('date'), day('2026-12-24'), '2026-12-24'],
    ['a time in the zone of the base', question('dateTime'), day('2026-12-24', '18:00'), '2026-12-24T17:00:00.000Z'],
    ['a time in the zone of the field', question('dateTime', { options: { timeZone: 'America/New_York' } }), day('2026-12-24', '18:00'), '2026-12-24T23:00:00.000Z'],
  ])('%s', (_, asked, answer, cell) => { expect(readAnswer(asked, answer, zone)).toEqual({ cell }); });
  it.each<[string, FormQuestion, Answer, string]>([
    ['words for a number', question('number'), text('some'), 'This is not a number'], ['less than nothing', question('number', { options: { allowNegative: false } }), text('-1'), 'This number can\'t be below 0'],
    ['half a day', question('date'), day('', '', true), 'This date isn\'t complete'], ['a day without a time', question('dateTime'), day('2026-12-24'), 'A time is missing'], ['a time without a day', question('dateTime'), day('', '18:00'), 'A date is missing'],
  ])('%s is a problem', (_, asked, answer, problem) => { expect(readAnswer(asked, answer, zone)).toEqual({ problem }); });
  it('waits for files, and names one that did not arrive', () => {
    const file = (more: Partial<AddedFile>): AddedFile => ({ key: 'k', name: 'plan.pdf', size: 1, type: '', id: 'att1', share: 1, problem: null, ...more });
    const read = (...files: AddedFile[]) => readAnswer(question('attachment'), { as: 'files', files }, zone);
    expect([read(), read(file({})), read(file({}), file({ id: null }))]).toEqual([{ cell: null }, { cell: ['att1'] }, { problem: 'Wait until all files have arrived' }]);
    expect(read(file({ id: null, problem: 'No' }))).toEqual({ problem: 'plan.pdf hasn\'t arrived. Try again or take it out.' });
  });
});

describe('what the builder suggests', () => {
  const link = { id: newId('record'), name: 'Quay north' };
  it.each<[string, FormQuestion, Answer]>([
    ['a number', question('percent', { defaultValue: 0.25 }), text('25%')], ['a tick', question('checkbox', { defaultValue: true }), { as: 'tick', isOn: true }],
    ['an option', question('singleSelect', { defaultValue: options.done }), { as: 'chosen', chosen: [{ id: options.done, name: 'Done, really' }] }],
    ['an option that is gone', question('singleSelect', { defaultValue: newId('option') }), { as: 'chosen', chosen: [] }], ['records', question('link', { defaultValue: [link] }), { as: 'chosen', chosen: [link] }],
    ['a person', question('singleUser', { defaultValue: { id: 'usr1', name: 'Ada' } }), { as: 'chosen', chosen: [{ id: 'usr1', name: 'Ada' }] }],
    ['a time', question('dateTime', { defaultValue: '2026-12-24T17:00:00.000Z' }), { ...day('2026-12-24', '18:00'), moment: '2026-12-24T17:00:00.000Z' } as Answer], ['nothing', question('date'), day('')],
  ])('is filled in: %s', (_, asked, answer) => { expect(firstAnswer(asked, zone)).toEqual(answer); });
});

describe('answers from the address', () => {
  it('go by the ID before the name, whatever its case', () => {
    const [name, city] = [question('text', { name: 'Full name' }), question('text', { name: 'City' })];
    expect([...textsIn(`?full+name=By%20name&${name.fieldId}=By%20ID&city=a&city=b&other=x`, [name, city])]).toEqual([[name.fieldId, ['By ID']], [city.fieldId, ['a', 'b']]]);
  });
  const nobody = { search: vi.fn(() => Promise.reject(new Error('not asked for'))), people: () => Promise.reject(new Error('not asked for')) };
  it.each<[string, FormQuestion, string[], Answer]>([
    ['text', question('text'), ['a\nb'], text('a b')], ['long text', question('longText'), ['a\nb'], text('a\nb')], ['a number stays text', question('number'), ['about 3'], text('about 3')],
    ['a tick', question('checkbox'), ['Yes'], { as: 'tick', isOn: true }], ['no tick', question('checkbox'), ['0'], { as: 'tick', isOn: false }], ['stars', question('rating'), ['4'], { as: 'stars', stars: 4 }],
    ['an option with a comma in its name', question('singleSelect'), ['done, REALLY'], { as: 'chosen', chosen: [{ id: options.done, name: 'Done, really' }] }],
    ['options with commas between', question('multiSelect'), ['red, green'], { as: 'chosen', chosen: [{ id: options.red, name: 'Red' }, { id: options.green, name: 'Green' }] }],
    ['the same option twice', question('multiSelect'), ['red', 'Red'], { as: 'chosen', chosen: [{ id: options.red, name: 'Red' }] }],
    ['a day', question('date'), ['2026-12-24'], day('2026-12-24')], ['a day as people write it', question('date', { options: { format: 'european' } }), ['24.12.2026'], day('2026-12-24')],
    ['a day with a time', question('dateTime'), ['2026-12-24 18:00'], { ...day('2026-12-24', '18:00'), moment: '2026-12-24T17:00:00.000Z' } as Answer],
  ])('%s', async (_, asked, texts, answer) => { expect(await filledFrom(asked, texts, zone, nobody)).toEqual({ answer }); });
  it.each<[string, FormQuestion, string]>([
    ['an option that isn\'t there', question('singleSelect'), 'Late'], ['a day that isn\'t there', question('date'), '2026-02-30'], ['too many stars', question('rating'), '6'], ['half a star', question('rating'), '2.5'],
    ['something for a tick', question('checkbox'), 'maybe'], ['a file', question('attachment'), 'x.pdf'], ['one letter for a record', question('link'), 'Q'], ['one of two options', question('multiSelect'), 'red, blue'],
  ])('%s is told, and nothing is filled in', async (_, asked, given) => { expect(await filledFrom(asked, [given], zone, nobody)).toEqual({ remark: expect.stringContaining(`“${given}”`) }); });
  it('finds a record by its whole name, and only if there is one', async () => {
    const found = (...names: string[]) => ({ ...nobody, search: () => Promise.resolve({ choices: names.map((name, index) => ({ id: `rec${index}` as const, name })), more: false }) });
    expect(await filledFrom(question('link'), ['quay north'], zone, found('Quay north 2', 'Quay North'))).toEqual({ answer: { as: 'chosen', chosen: [{ id: 'rec1', name: 'Quay North' }] } });
    expect(await filledFrom(question('link'), ['Quay'], zone, found('Quay', 'quay'))).toHaveProperty('remark');
  });
});
