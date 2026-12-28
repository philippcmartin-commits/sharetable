import { describe, expect, it } from 'vitest';
import type { DraftStep, SecretSummary, SecretUse } from '@sharetable/shared';
import { ApiError } from '../../src/api/ApiError.ts';
import { guardedIn, refusedKind, withStored } from '../../src/automations/draft/guarded.ts';
import { refusedForSecret, whyGoneForGood, withoutLockedSecrets } from '../../src/automations/draft/scripts.ts';
import { addressText, isSameAddress, portFrom } from '../../src/automations/secrets/addresses.ts';
import { deleteText, hasSeveralLines, secretNameProblem, secretValueProblem, usedText } from '../../src/automations/secrets/secretWords.ts';
import { ONLY_MAKER, formOf, goesOnText, mayShare, mayTurnTo, sharedText, sharingOf, oddText } from '../../src/automations/secrets/sharingWords.ts';
import { problemWords } from '../../src/automations/settings/problemWords.ts';
import { freeName, inputNameProblem, outputNameProblem, renamed } from '../../src/automations/settings/script/names.ts';
import type { Inputs } from '../../src/automations/settings/script/names.ts';
import { stepSummary } from '../../src/automations/steps/stepSummary.ts';
import { offeredSteps } from '../../src/automations/steps/stepWords.ts';
import { scopeOf } from '../../src/automations/values/scope.ts';
import { base, choose, draft, find, repeat, script, shown, step } from './invented.ts';

const value = (text: string) => ({ k: 'value', value: text }) as const;
describe('scripts of somebody who may not write them', () => {
  const stored = draft(find('a'), choose('g', [script('s', { code: 'stored' })], []));
  it('are found at any depth', () => {
    expect(guardedIn(['runScript'], stored.steps[1] as DraftStep)).toBe('runScript');
    expect(guardedIn(['runScript'], repeat('r', [choose('g', [find('b')])]))).toBeNull();
    expect(guardedIn(['sendEmail'], stored.steps[1] as DraftStep)).toBeNull();
  });
  it('stay where they were moved to and keep their note, but have the stored content', () => {
    const now = withStored(draft(script('s', { code: 'other', description: 'Why' }), find('a')), stored, ['runScript']);
    expect(shown(now.steps)).toBe('s a');
    expect(now.steps[0]).toMatchObject({ code: 'stored', description: 'Why' });
  });
  it('are gone if they are not stored, also inside of a group, and nothing else is', () => {
    expect(shown(withStored(draft(find('a'), choose('g', [script('new'), script('s', { code: 'stored' })], [script('two')])), stored, ['runScript']).steps)).toBe('a g[s | ]');
  });
  it('leave the draft as it is when nothing is wrong with them', () => {
    const now = draft(script('s', { code: 'stored', description: 'New note' }), find('z'));
    expect(withStored(now, stored, ['runScript'])).toBe(now);
  });
  it('are not offered as a new step', () => {
    expect(offeredSteps(['runScript'])).not.toContain('runScript');
    expect(offeredSteps([])).toContain('runScript');
  });
});
describe('emails of somebody who may not send them', () => {
  const email = (id: string, subject: string): DraftStep => ({ id: step(id), type: 'sendEmail', subject: value(subject) });
  const stored = draft(email('m', 'stored'), script('s', { code: 'stored' }));
  const typed = draft(email('m', 'other'), email('new', 'x'), script('s', { code: 'typed' }));
  it('are as they were saved, and a script of the same person stays as it was typed', () => {
    expect(withStored(typed, stored, ['sendEmail']).steps).toMatchObject([{ id: step('m'), subject: value('stored') }, { code: 'typed' }]);
  });
  it('are told apart from scripts in a refusal', () => {
    const refusal = (id: string) => refusedKind(new ApiError('notAllowed', 'No', ['draft', step(id)]), typed);
    expect([refusal('m'), refusal('s'), refusal('gone'), refusedKind(new Error(), typed)]).toEqual(['sendEmail', 'runScript', null, null]);
  });
  it('are not offered, and are gone for good once they are deleted', () => {
    expect(offeredSteps(['sendEmail'])).not.toContain('sendEmail');
    expect(offeredSteps(['sendEmail'])).toContain('notify');
    expect(whyGoneForGood(email('m', 'x'), ['sendEmail'], [])).toMatch(/right "Send emails"/);
    expect(whyGoneForGood(email('m', 'x'), ['runScript'], [])).toBeNull();
  });
});
describe('names of inputs and outputs', () => {
  it('of an input are names in code, each once', () => {
    expect(['title', '_a1', '$x', 'Title'].map((name) => inputNameProblem(name, ['TITLE']))).toEqual([null, null, null, null]);
    for (const bad of ['', '1a', 'a b', 'a-b', 'größe', '__proto__']) expect(inputNameProblem(bad, []), bad).not.toBeNull();
    expect(inputNameProblem('title', ['title'])).toBe('There is already an input "title".');
  });
  it('of an output can be any text, each once', () => {
    expect(['Number of projects', 'größe', 'x'.repeat(255)].map((name) => outputNameProblem(name, []))).toEqual([null, null, null]);
    for (const bad of ['', '  ', 'x'.repeat(256)]) expect(outputNameProblem(bad, []), bad).not.toBeNull();
    expect(outputNameProblem('a', ['a'])).toBe('There is already an output "a".');
  });
  it('finds the next free one', () => { expect([freeName('input', []), freeName('input', ['input', 'input3']), freeName('input', ['input', 'input2'])]).toEqual(['input', 'input2', 'input3']); });
  it('renames at the same place', () => {
    const inputs: Inputs = { a: value('1'), b: value('2'), c: value('3') };
    expect(Object.entries(renamed(inputs, 'b', 'z'))).toEqual([['a', value('1')], ['z', value('2')], ['c', value('3')]]);
  });
});
describe('what is missing in a script', () => {
  const one = script('s', { inputs: { list: null, title: value('x') } });
  const said = (path: (string | number)[], message: string): string => problemWords({ stepId: step('s'), path, message }, one);
  it('names the input, whatever it is called', () => {
    expect(said(['inputs', 'list'], 'Choose a list')).toBe('The input "list" has no value yet');
    expect(said(['inputs', 'title'], 'This is gone')).toBe('Input "title": This is gone');
    expect(said(['code'], 'Write the code')).toBe('Write the code');
  });
  it('says how long the code is', () => {
    const text = (code: string): string => stepSummary(script('s', { code }), base, scopeOf(draft(), null, base));
    expect([text(''), text(' \n'), text('a'), text('a\nb')]).toEqual(['no code yet', 'no code yet', '1 line', '2 lines']);
  });
});
const use = (name: string, more: Partial<SecretUse> = {}): SecretUse => ({ id: 'wflA', name, revision: 1, allowed: 'all', allowedBy: { id: 'usrB', name: 'Ben' }, isStillShared: true, ...more });
describe('scripts with a secret that is not shared with somebody', () => {
  const stored = draft(script('mine', { secretNames: ['OWN'] }), choose('g', [script('theirs', { code: 'stored', secretNames: ['KEY'] })], []));
  const locked = [step('theirs')];
  it('lose their secrets in a copy, however deep, and nothing else changes', () => {
    const copy = withoutLockedSecrets(stored, locked);
    expect(copy.steps[0]).toBe(stored.steps[0]);
    expect(copy.steps[1]).toMatchObject({ branches: [{ steps: [{ id: 'theirs', code: 'stored', secretNames: [] }] }, {}] });
    expect(withoutLockedSecrets(stored, [])).toBe(stored);
  });
  it('are gone for good once they are deleted, also with their group', () => {
    const [mine, group] = stored.steps as [DraftStep, DraftStep];
    expect([whyGoneForGood(mine, [], locked), whyGoneForGood(group, [], []), whyGoneForGood(find('a'), ['runScript'], locked)]).toEqual([null, null, null]);
    expect(whyGoneForGood(group, [], locked)).toMatch(/secret that isn't shared/);
    expect(whyGoneForGood(mine, ['runScript'], [])).toMatch(/right "Scripts"/);
  });
  it('are the only thing left out after a refusal, so other scripts keep what was typed', () => {
    const refusal = (path: string[], code: 'notAllowed' | 'conflict' = 'notAllowed') => new ApiError(code, 'No', path);
    expect([refusedForSecret(refusal(['draft', 'theirs', 'secretNames'])), refusedForSecret(refusal(['draft', 'theirs'])), refusedForSecret(refusal(['draft', 'theirs', 'secretNames'], 'conflict')), refusedForSecret(new Error())]).toEqual(['theirs', null, null, null]);
    const typed = draft(script('mine', { code: 'typed' }), script('theirs', { code: 'typed', secretNames: ['KEY'] }));
    expect(withStored(typed, stored, ['runScript'], step('theirs')).steps).toMatchObject([{ code: 'typed' }, { code: 'stored' }]);
  });
});
describe('who may use a secret', () => {
  const people = { users: [{ id: 'usrC' as const, name: 'Cleo' }], groups: [{ id: 'grpD' as const, name: 'Design' }] };
  const makes = { id: 'usrB' as const, name: 'Ben' };
  it('comes back from the form as it went in, and nobody chosen is no answer', () => {
    expect(sharingOf(formOf({ sharedWith: 'chosen', chosen: people }))).toEqual({ with: 'chosen', userIds: ['usrC'], groupIds: ['grpD'] });
    expect([sharingOf({ kind: 'chosen', ids: [] }), sharingOf({ kind: 'everybody', ids: ['user:usrC'] }), sharingOf(ONLY_MAKER)]).toEqual([null, { with: 'everybody' }, { with: 'maker' }]);
  });
  it('is only offered to be fewer to whoever looks after it without having made it', () => {
    const offered = (mayChange: SecretSummary['mayChange'], sharedWith: SecretSummary['sharedWith']) => (['maker', 'chosen', 'everybody'] as const).filter((kind) => mayTurnTo({ mayChange, sharedWith }, kind));
    expect(offered('all', 'maker')).toHaveLength(3);
    expect([offered('narrow', 'maker'), offered('narrow', 'chosen'), offered('narrow', 'everybody')]).toEqual([['maker'], ['maker', 'chosen'], ['maker', 'chosen', 'everybody']]);
    expect(offered(null, 'everybody')).toEqual([]);
    expect([mayShare({ mayChange: 'narrow', sharedWith: 'maker' }), mayShare({ mayChange: 'all', sharedWith: 'maker' }), mayShare({ mayChange: null, sharedWith: 'everybody' })]).toEqual([false, true, false]);
  });
  it('is said in a sentence', () => {
    const said = (one: Pick<SecretSummary, 'sharedWith' | 'chosen'>, me = 'usrB') => sharedText({ createdBy: makes, ...one }, me);
    expect([said({ sharedWith: 'maker', chosen: null }), said({ sharedWith: 'maker', chosen: null }, 'usrA')]).toEqual(['Only you can use it', 'Only Ben can use it']);
    expect([said({ sharedWith: 'chosen', chosen: people }), said({ sharedWith: 'chosen', chosen: null }, 'usrC')]).toEqual(['Shared with Cleo and Design (group)', 'Shared with you']);
    expect(said({ sharedWith: 'everybody', chosen: null })).toBe('Shared with everybody who may write scripts here');
  });
  it('shows what is wrong where it is used, and only that', () => {
    expect(oddText(use('Mail'))).toBeNull();
    expect(oddText(use('Mail', { allowed: 'none', allowedBy: null, isStillShared: false }))).toContain('may not use it');
    expect(oddText(use('Mail', { isStillShared: false }))).toContain('although Ben, who allowed that');
    expect(oddText(use('Mail', { isStillShared: false, allowedBy: null }))).toContain('is gone');
    expect(oddText(use('Mail', { allowed: 'draft' }))).toContain('another version');
    expect([goesOnText({ uses: 2, usedBy: [use('Mail'), use('Stock', { allowedBy: null })] }), goesOnText({ uses: 1, usedBy: [] })]).toEqual([expect.stringContaining('"Mail" (allowed by Ben) and "Stock"'), expect.stringContaining('One automation')]);
  });
});
describe('secrets', () => {
  const used = (uses: number, ...names: string[]): Pick<SecretSummary, 'uses' | 'usedBy'> => ({ uses, usedBy: names.map((name) => use(name)) });
  it('have a name like in code, once whatever its capitals', () => {
    expect(secretNameProblem('API_KEY', ['OTHER'])).toBeNull();
    for (const bad of ['', '1A', 'A-B', '$A', 'A B', 'x'.repeat(101)]) expect(secretNameProblem(bad, []), bad).not.toBeNull();
    expect(secretNameProblem('api_key', ['API_KEY'])).toContain('"API_KEY"');
  });
  it('have 8 to 10,000 characters, and what is said about them never has the value in it', () => {
    expect([secretValueProblem('x'.repeat(8)), secretValueProblem('x'.repeat(10_000))]).toEqual([null, null]);
    for (const bad of ['', 'qzqzqzq', 'qz'.repeat(5001)]) expect(secretValueProblem(bad)).toMatch(/^(?!.*qz).+/);
  });
  it('notice a line break inside, not one that came along at the end', () => {
    expect([hasSeveralLines('abc\r\n'), hasSeveralLines('abc'), hasSeveralLines('a\nb')]).toEqual([false, false, true]);
  });
  it('say who uses them, with names only if there are some', () => {
    expect(usedText(used(0))).toBe('Not used by any automation');
    expect(usedText(used(2, 'Mail', 'Stock'))).toBe('Used by "Mail" and "Stock"');
    expect(usedText(used(3))).toBe('Used by 3 automations');
    expect(deleteText(used(1, 'Mail'))).toMatch(/^It is used by "Mail"\. The script there stops working\./);
    expect(deleteText(used(0))).toMatch(/^No automation uses it\./);
  });
});
describe('addresses', () => {
  it('are written as in an address', () => { expect([addressText({ host: 'nas.example', port: 80 }), addressText({ host: 'fd00::1', port: 443 })]).toEqual(['nas.example:80', '[fd00::1]:443']); });
  it('are the same only with the same port', () => {
    expect(isSameAddress({ host: 'a', port: 1 }, { host: 'a', port: 1 })).toBe(true);
    expect(isSameAddress({ host: 'a', port: 1 }, { host: 'a', port: 2 })).toBe(false);
  });
  it('have a port from 1 to 65535', () => { expect(['1', ' 443 ', '65535', '0', '65536', '', '80a', '-1', '1e3'].map(portFrom)).toEqual([1, 443, 65535, null, null, null, null, null, null]); });
});
