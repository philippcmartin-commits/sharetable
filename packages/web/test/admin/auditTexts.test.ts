import { describe, expect, it } from 'vitest';
import { routeList } from '@sharetable/shared';
import type { Id } from '@sharetable/shared';
import { AUDIT_TEXTS, didText, whoText } from '../../src/admin/auditTexts.ts';
import DE from '../../../words/de/web/admin.json' with { type: 'json' };
import FR from '../../../words/fr/web/admin.json' with { type: 'json' };

const IN_GERMAN: Readonly<Record<string, unknown>> = DE;
const IN_FRENCH: Readonly<Record<string, unknown>> = FR;

describe('audit texts', () => {
  it('has a sentence for every action a route writes to the log', () => {
    const actions = [...new Set(routeList.flatMap((route) => (route.audit === undefined ? [] : [route.audit])))].sort();
    expect(actions.length).toBeGreaterThan(0);
    for (const action of actions) {
      expect(AUDIT_TEXTS[action], `no text for ${action}`).toMatch(/^[a-z].*[^.]$/);
    }
  });
  it('has one for every change by an AI that stands in no history, and says that it was one', () => {
    // These have their history, or no tool: `packages/server/src/mcp/toolRoutes.ts`.
    const others = ['createComment', 'uploadAttachment', 'clickButton'];
    const onlyByAi = routeList.filter((route) => route.method !== 'GET' && route.tokens === 'write' && route.audit === undefined && !others.includes(route.name)).map(({ name }) => name);
    expect(onlyByAi.length).toBeGreaterThan(0);
    for (const name of onlyByAi) expect(AUDIT_TEXTS[name], `no text for ${name}`).toMatch(/ through an AI$/);
  });
  it('says of whatever failed that it was not done, in every language', () => {
    for (const action of Object.keys(AUDIT_TEXTS).filter((one) => one !== 'readLimitReached')) {
      const text = didText({ action, details: { result: 'failed' } });
      expect(text, action).toMatch(/^could not .*[^.]$/);
      expect(IN_GERMAN[text], action).toMatch(/^konnte .*\b(nicht|kein|keine|keinen|niemanden)\b/);
      expect(IN_FRENCH[text], action).toMatch(/^n’a pas pu /);
      expect(didText({ action, details: { result: 'done' } }), action).toBe(AUDIT_TEXTS[action]);
    }
    expect(didText({ action: 'confirmPassword', details: { result: 'failed' } })).toBe('could not confirm their password');
    expect(didText({ action: 'moreFailures', details: { result: 'failed' } })).toContain('failed');
    expect(didText({ action: 'somethingNew', details: { result: 'failed' } })).toBe('could not do this: somethingNew');
  });
  it('says who it was, and tells a stranger from the server itself', () => {
    const names = [{ id: 'usrAda', name: 'Ada' }];
    const who = (userId: string | null, address: string | null): string => whoText({ userId: userId as Id<'user'> | null, address }, names);
    expect([who('usrAda', '::1'), who('usrGone', '::1'), who(null, '203.0.113.7'), who(null, null), who(null, '')]).toEqual(['Ada', 'A removed user', 'Somebody', 'The system', 'The system']);
  });
});
