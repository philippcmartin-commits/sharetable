import { describe, expect, it } from 'vitest';
import type { AutomationMessage, DraftStep, Expression, StepMail } from '@sharetable/shared';
import { mailIn, mailStateText, receiverText } from '../../src/automations/mail/mailOutput.ts';
import { newStep } from '../../src/automations/draft/newStep.ts';
import { stepSummary } from '../../src/automations/steps/stepSummary.ts';
import { changesOfTest, wouldTell } from '../../src/automations/testing/results.ts';
import { fits } from '../../src/automations/values/fitting.ts';
import { scopeOf } from '../../src/automations/values/scope.ts';
import { withMessageRead } from '../../src/inbox/InboxMessage.tsx';
import { PROJECTS, base, draft, find, repeat, step } from './invented.ts';

const typed = (text: string): Expression => ({ k: 'value', value: text });
const title: Expression = { k: 'ref', from: 'trigger', path: ['cells', 'fldTitle'] };
const email = { id: 'm', type: 'sendEmail', to: { k: 'text', parts: [typed('kim@example.com, '), title] }, subject: typed('Hi') } as unknown as DraftStep;
const notice = { id: 'n', type: 'notify', text: typed('First line\nSecond line') } as unknown as DraftStep;

describe('the steps that tell people something', () => {
  const scope = scopeOf(draft(email), step('m'), base);
  it('say on their card whom or what they are about, with names for the values', () => {
    expect(stepSummary(email, base, scope)).toMatch(/^kim@example\.com, .*Title/);
    expect(stepSummary(notice, base, scope)).toBe('First line');
  });
  it('begin without a copy, and lead to the record that is at hand', () => {
    expect(newStep('sendEmail')).toMatchObject({ cc: null, replyTo: null });
    expect(newStep('notify', { tableId: PROJECTS, recordId: title })).toMatchObject({ userIds: [], groupIds: [], people: null, recordId: title });
  });
  it('take people and addresses as receivers, and everything but files into a text', () => {
    const [text, person, file, number] = [{ is: 'text' }, { is: 'person' }, { is: 'file' }, { is: 'number' }] as Parameters<typeof fits>[0][];
    const all = (takes: 'receivers' | 'people' | 'text'): boolean[] => [text, person, file, number].map((shape) => fits(shape as Parameters<typeof fits>[0], { takes }, base));
    expect([all('receivers'), all('people'), all('text')]).toEqual([[true, true, false, false], [false, true, false, false], [true, true, false, true]]);
  });
  it('tell nobody in a test, and change nothing', () => {
    const all = draft(find('a'), repeat('r', [email]));
    expect([wouldTell(all, null), wouldTell(all, step('m')), wouldTell(all, step('a')), wouldTell(draft(notice), null)]).toEqual([true, true, false, true]);
    expect(changesOfTest(all, null, base)).toEqual([]);
  });
});
describe('an email in the history', () => {
  const whole = { sent: true, count: 1, to: [{ address: null, name: 'Ben' }], cc: [], replyTo: null, subject: 'Hi', body: [] };
  it('is drawn when it is whole, and like any other value when it was cut', () => {
    expect(mailIn(whole)).toMatchObject({ subject: 'Hi' });
    expect([mailIn({ cut: true, length: 90_000, start: '{"sent"' }), mailIn(null), mailIn({ ...whole, body: 'x' }), mailIn({ ...whole, to: undefined })]).toEqual([null, null, null, null]);
  });
  it('names people, and writes addresses only where the automation has them', () => {
    expect([receiverText({ address: null, name: 'Ben' }), receiverText({ address: 'kim@example.com', name: null })]).toEqual(['Ben', 'kim@example.com']);
  });
  it('says of each receiver how it went, and why not', () => {
    const said = (state: StepMail['state'], problem: StepMail['problem'] = null): string => mailStateText({ state, problem });
    expect([said('waiting'), said('sent'), said('failed')]).toEqual(['Waiting', 'Sent', 'Failed']);
    expect(said('failed', 'recipientRefused')).toMatch(/^Failed: .+/);
    expect(said('unknown')).toMatch(/^Unknown: .+/);
  });
});
describe('messages in the inbox', () => {
  it('are read one by one or all at once', () => {
    const messages = [{ id: 'a', unread: true }, { id: 'b', unread: true }] as unknown as AutomationMessage[];
    expect(withMessageRead(messages, 'b').map(({ unread }) => unread)).toEqual([true, false]);
    expect(withMessageRead(messages, null).map(({ unread }) => unread)).toEqual([false, false]);
  });
});
