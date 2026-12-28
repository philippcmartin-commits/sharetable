import { describe, expect, it, vi } from 'vitest';
import type { FormChoices, FormFile, FormQuestion, FormSent, FormView } from '@sharetable/shared';
import { ApiError } from '../../src/api/ApiError.ts';
import type { Answer } from '../../src/forms/fill/answers.ts';
import { Filling } from '../../src/forms/fill/Filling.ts';
import { fillingFor, keepForm } from '../../src/forms/fill/kept.ts';
import type { FormWay } from '../../src/forms/fill/way.ts';
import { formOf, question } from './questions.ts';

const text = (value: string): Answer => ({ as: 'text', text: value });
const offline = new ApiError('offline', 'The server cannot be reached.');
const settled = () => new Promise((resolve) => { setTimeout(resolve, 0); });
function way(more: Partial<FormWay> = {}) {
  const sent: { values: Record<string, unknown>; key: string }[] = [];
  const made: FormWay = {
    read: () => Promise.reject(new Error('not here')), send: (values, key): Promise<FormSent> => { sent.push({ values, key }); return Promise.resolve({ recordId: null }); },
    search: (): Promise<FormChoices> => Promise.resolve({ choices: [], more: false }), upload: (_, file): Promise<FormFile> => Promise.resolve({ id: `att${file.name}` as const, filename: file.name, size: file.size }), people: () => Promise.resolve([]), ...more,
  };
  return { made, sent };
}
const file = (name: string, size = 1): File => new File(['x'.repeat(size)], name);

describe('sending', () => {
  const name = question('text', { required: true });
  const notes = question('longText');
  it('stops at the first problem, asks for the focus each time and keeps what was written', async () => {
    const { made, sent } = way();
    const filling = new Filling(formOf([name, notes]), made);
    filling.write(notes.fieldId, text('Long'));
    await filling.send();
    const { look, problems, answers } = filling.state.get();
    expect([look, [...problems.keys()], answers.get(notes.fieldId), sent.length]).toEqual([{ fieldId: name.fieldId }, [name.fieldId], text('Long'), 0]);
    await filling.send();
    expect(filling.state.get().look).not.toBe(look);
    filling.write(name.fieldId, text('Me'));
    expect(filling.state.get().problems.size).toBe(0);
    await filling.send();
    expect(sent.map(({ values }) => values)).toEqual([{ [name.fieldId]: 'Me', [notes.fieldId]: 'Long' }]);
    expect(filling.state.get().isSent).toBe(true);
  });
  it('happens once for a double click', async () => {
    const { made, sent } = way();
    const filling = new Filling(formOf([notes]), made);
    await Promise.all([filling.send(), filling.send()]);
    await filling.send();
    expect(sent).toHaveLength(1);
  });
  it('uses the same key again when the server was away, and another one for the next answer', async () => {
    const keys: string[] = [];
    let isAway = true;
    const { made } = way({ send: (_, key) => { keys.push(key); return isAway ? Promise.reject(offline) : Promise.resolve({ recordId: null }); } });
    const filling = new Filling(formOf([notes]), made);
    filling.write(notes.fieldId, text('Kept'));
    await filling.send();
    expect(filling.state.get()).toMatchObject({ isBusy: false, isSent: false, wrong: { canSendAnew: false, text: expect.stringContaining('still here') } });
    expect(filling.state.get().answers.get(notes.fieldId)).toEqual(text('Kept'));
    isAway = false;
    await filling.send();
    filling.again();
    expect(filling.state.get().answers.get(notes.fieldId)).toEqual(text(''));
    await filling.send();
    expect([keys[1] === keys[0], keys[2] === keys[1]]).toEqual([true, false]);
  });
  it('says when an answer had arrived before it was changed, and makes a new one only when asked to', async () => {
    const keys: string[] = [];
    const { made } = way({ send: (_, key) => { keys.push(key); return new Set(keys).size === 1 ? Promise.reject(new ApiError('idempotencyMismatch', 'No')) : Promise.resolve({ recordId: null }); } });
    const filling = new Filling(formOf([notes]), made);
    await filling.send();
    expect(filling.state.get().wrong?.canSendAnew).toBe(true);
    await filling.sendAnew();
    expect([new Set(keys).size, filling.state.get().isSent]).toEqual([2, true]);
  });
  it('shows a refusal at its question, or below all if that isn\'t asked', async () => {
    let path = ['values', notes.fieldId];
    const { made } = way({ send: () => Promise.reject(new ApiError('invalidValue', 'Too long', path)) });
    const filling = new Filling(formOf([notes]), made);
    await filling.send();
    expect([[...filling.state.get().problems], filling.state.get().wrong]).toEqual([[[notes.fieldId, 'Too long']], null]);
    path = ['values', 'fldGone'];
    await filling.send();
    expect([filling.state.get().problems.size, filling.state.get().wrong?.text]).toEqual([0, 'Too long']);
  });
  it('sends nothing when it is only looked at', async () => {
    const upload = vi.fn();
    const { made, sent } = way({ upload });
    const files = question('attachment');
    const filling = new Filling(formOf([files]), made, { isTrial: true });
    filling.addFiles(files.fieldId, [file('a')]);
    await settled();
    await filling.send();
    expect([sent.length, upload.mock.calls.length, filling.state.get().isSent]).toEqual([0, 0, true]);
  });
});

describe('files', () => {
  const files = question('attachment');
  const now = (filling: Filling) => { const answer = filling.state.get().answers.get(files.fieldId); return answer?.as === 'files' ? answer.files : []; };
  it('come one after the other, tell how far they are, and can be taken out on the way', async () => {
    const running: { name: string; signal: AbortSignal; progress: (share: number) => void; done: () => void }[] = [];
    const { made } = way({ upload: (_, { name }, progress, signal) => new Promise((resolve, reject) => {
      running.push({ name, signal, progress, done: () => { resolve({ id: `att${name}` as const, filename: name, size: 1 }); } });
      signal.addEventListener('abort', () => { reject(new Error('stopped')); });
    }) });
    const filling = new Filling(formOf([files]), made);
    filling.addFiles(files.fieldId, [file('a'), file('b')]);
    await settled();
    expect(running.map(({ name }) => name)).toEqual(['a']);
    running[0]?.progress(0.5);
    expect(now(filling).map(({ share }) => share)).toEqual([0.5, 0]);
    filling.takeOut(files.fieldId, now(filling)[0]?.key ?? '');
    await settled();
    expect([running[0]?.signal.aborted, running.map(({ name }) => name)]).toEqual([true, ['a', 'b']]);
    running[1]?.done();
    await settled();
    expect(now(filling)).toMatchObject([{ name: 'b', id: 'attb', problem: null }]);
  });
  it('that did not arrive can be tried again', async () => {
    let isAway = true;
    const { made } = way({ upload: (_, { name }) => (isAway ? Promise.reject(offline) : Promise.resolve({ id: `att${name}` as const, filename: name, size: 1 })) });
    const filling = new Filling(formOf([files]), made);
    filling.addFiles(files.fieldId, [file('a')]);
    await settled();
    expect(now(filling)).toMatchObject([{ id: null, problem: 'The server cannot be reached.' }]);
    isAway = false;
    filling.tryAgain(files.fieldId, now(filling)[0]?.key ?? '');
    await settled();
    expect(now(filling)).toMatchObject([{ id: 'atta', problem: null }]);
  });
  it('that are too large or too many are refused before they are sent', async () => {
    const { made } = way();
    const other = question('attachment');
    const filling = new Filling(formOf([files, other]), made);
    filling.addFiles(files.fieldId, [file('large', 1001), file('exact', 1000)]);
    expect(filling.state.get().problems.get(files.fieldId)).toMatch(/^large is too large/);
    filling.addFiles(other.fieldId, [file('1'), file('2'), file('3')]);
    expect(filling.state.get().problems.get(other.fieldId)).toBe('At most 3 files fit into one answer.');
    await settled();
    expect([now(filling).map(({ name }) => name), filling.state.get().answers.get(other.fieldId)]).toMatchObject([['exact'], { files: [{ name: '1' }, { name: '2' }] }]);
  });
});

describe('the address', () => {
  const name = question('text', { name: 'Name' });
  it('fills in only if the builder allows it, and never over what somebody wrote', async () => {
    const at = (more: Partial<FormView>) => new Filling(formOf([name], more), way().made, { address: '?name=Kim' });
    const [no, yes, late] = [at({}), at({ mayPrefill: true }), at({ mayPrefill: true })];
    late.write(name.fieldId, text('Own'));
    await settled();
    expect([no, yes, late].map((filling) => filling.state.get().answers.get(name.fieldId))).toEqual([text(''), text('Kim'), text('Own')]);
  });
});

describe('coming back', () => {
  const [name, hours] = [question('text'), question('number')];
  it('finds what was written, also when the form is another one by now', () => {
    const { made } = way();
    const first = fillingFor('one', formOf([name, hours]), made, '');
    const leave = keepForm('one', first);
    first.write(name.fieldId, text('Me')); first.write(hours.fieldId, text('3'));
    leave();
    const changed: FormQuestion = { ...question('checkbox'), fieldId: hours.fieldId };
    const again = fillingFor('one', formOf([name, changed]), made, '');
    expect([...again.state.get().answers.values()]).toEqual([text('Me'), { as: 'tick', isOn: false }]);
    expect(fillingFor('two', formOf([name]), made, '')).not.toBe(first);
  });
  it('begins anew once it was sent', async () => {
    const { made } = way();
    const first = fillingFor('three', formOf([name]), made, '');
    const leave = keepForm('three', first);
    first.write(name.fieldId, text('Me'));
    await first.send();
    leave();
    expect(fillingFor('three', formOf([name]), made, '')).not.toBe(first);
  });
});
