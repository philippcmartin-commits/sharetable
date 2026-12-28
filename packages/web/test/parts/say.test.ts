import { createElement } from 'react';
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, expect, it } from 'vitest';
import { ENGLISH, speakAs } from '@sharetable/shared';
import { Say } from '../../src/parts/Say.tsx';

afterEach(() => { speakAs(() => ENGLISH); });
const shown = (props: Parameters<typeof Say>[0]): string => renderToStaticMarkup(createElement(Say, props));
const bold = (words: ReactNode): ReactNode => createElement('b', null, words);

it('puts parts into a sentence, in the order of the language', () => {
  const sentence = { text: 'Ask {who}, or <help>read {what}</help>.', who: bold('Ada <1>'), what: 'more', help: (words: ReactNode) => createElement('a', { href: '/help' }, words) };
  expect(shown(sentence)).toBe('Ask <b>Ada &lt;1&gt;</b>, or <a href="/help">read more</a>.');
  speakAs(() => ({ language: 'de', locale: 'de', words: { [sentence.text]: '<help>Lies {what}</help> oder frag {who}.' } }));
  expect(shown(sentence)).toBe('<a href="/help">Lies more</a> oder frag <b>Ada &lt;1&gt;</b>.');
});
it('has a form for one, and leaves alone what is no place', () => {
  const many = (count: number): string => shown({ text: '{count} of <b>{Name}</b>', one: 'One of <b>{Name}</b>', count });
  expect([many(1), many(1200)]).toEqual(['One of &lt;b&gt;{Name}&lt;/b&gt;', '1,200 of &lt;b&gt;{Name}&lt;/b&gt;']);
});
