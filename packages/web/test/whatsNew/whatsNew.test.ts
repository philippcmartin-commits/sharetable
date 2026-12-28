import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { SessionInfo } from '@sharetable/shared';
import { isBelow } from '@sharetable/shared';
import { RichText } from '../../src/parts/RichText.tsx';
import { hasNews, isNewTo, sawNews } from '../../src/whatsNew/seen.ts';

const PROJECT = 'https://github.com/invented/table';
const person = (id: string, version: string | null, isUpdate: boolean, more: Partial<SessionInfo> = {}): SessionInfo =>
  ({ user: { id: `usr${id}`, email: 'a@example.com', name: 'A' }, installed: { version, isUpdate, reportsTo: null }, viewingAs: null, ...more }) as SessionInfo;

describe('the dot', () => {
  it.each<[string, string | null, boolean, string | null, boolean]>([
    ['an update, for somebody who was here before', '0.2.0', true, null, true],
    ['the first version somebody knows', '0.2.0', false, null, false],
    ['a version seen already', '0.2.0', true, '0.2.0', false],
    ['the next one', '0.10.0', false, '0.9.0', true],
    ['an older one that came back', '0.1.0', true, '0.2.0', false],
    ['running from the source', null, true, '0.1.0', false],
  ])('%s', (_, version, isUpdate, last, shown) => { expect(isNewTo({ version, isUpdate, reportsTo: null }, last)).toBe(shown); });
  it('goes once seen, for this person alone, and comes back with the next version', () => {
    const [ada, ben] = [person('Ada', '0.2.0', true), person('Ben', '0.2.0', true)];
    expect([hasNews(ada), hasNews(ben)]).toEqual([true, true]);
    sawNews(ada);
    expect([hasNews(ada), hasNews(ben), hasNews(person('Ada', '0.2.1', true))]).toEqual([false, true, true]);
    // Going back to an older version and forward again is nothing new.
    sawNews(person('Ada', '0.1.0', true));
    expect(hasNews(ada)).toBe(false);
  });
  it('is never there for whoever isn\'t told the version, and seeing as somebody else changes nothing', () => {
    expect(hasNews(person('Cem', null, false, { installed: null }))).toBe(false);
    const viewing = person('Dan', '0.2.0', true, { viewingAs: { userId: 'usrX', baseId: 'appX', name: 'X' } as unknown as NonNullable<SessionInfo['viewingAs']> });
    sawNews(viewing);
    expect([hasNews(viewing), hasNews(person('Dan', '0.2.0', true))]).toEqual([false, true]);
  });
});

describe('text from elsewhere', () => {
  it.each([`${PROJECT}/issues/3`, PROJECT, `${PROJECT}/`, `${PROJECT}/a/../b`])('may lead to %s', (address) => { expect(isBelow(address, PROJECT)).toBe(true); });
  it.each([
    'https://github.com/invented/tables', 'https://github.com/invented', `${PROJECT}/../../evil/x`, `${PROJECT}/%2e%2e/%2E%2e/evil`, 'http://github.com/invented/table/x', 'https://github.com.evil.example/invented/table/x',
    'https://github.com@evil.example/invented/table/x', 'https://a:b@github.com/invented/table/x', 'https://github.com:444/invented/table/x', 'mailto:a@example.com', 'nothing',
  ])('never leads to %s', (address) => { expect(isBelow(address, PROJECT)).toBe(false); });
  it('is shown as text, with links to the project alone', () => {
    const text = `### Security\n\n- <img src=x onerror=alert(1)> **bold** [Good](${PROJECT}/pull/1) [Bad](https://evil.example/) https://evil.example/2`;
    const page = renderToStaticMarkup(createElement(RichText, { text, linksBelow: PROJECT }));
    expect(page.match(/<a [^>]*>/g)).toEqual([`<a href="${PROJECT}/pull/1" target="_blank" rel="noopener noreferrer nofollow">`]);
    expect(page).toContain('&lt;img src=x onerror=alert(1)&gt; <strong>bold</strong>');
    expect(page).toContain('Bad https://evil.example/2');
    // Elsewhere, what people write themselves keeps its links.
    expect(renderToStaticMarkup(createElement(RichText, { text })).match(/<a /g)).toHaveLength(3);
  });
});
