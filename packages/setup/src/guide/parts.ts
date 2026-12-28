import { t } from '../../../shared/src/language/speech.ts';
import { h } from '../window/html.ts';
import type { Html } from '../window/html.ts';

/** A way to go on, with a line that says what it means. */
export const choice = (href: string, name: string, meaning: string): Html => h('a', { class: 'choice', href }, h('strong', {}, name), h('span', {}, meaning));
/** One of several answers. */
export const answer = (name: string, value: string, isChosen: boolean, words: string, meaning: string | null = null): Html => h('label', { class: 'choice' },
  h('input', { type: 'radio', name, value, required: true, checked: isChosen }), h('span', {}, h('strong', {}, words), meaning === null ? null : h('span', {}, meaning)));
/** A yes or no. What isn't checked isn't sent. */
export const checkbox = (name: string, isChecked: boolean, words: string, meaning: string): Html => h('label', { class: 'choice' },
  h('input', { type: 'checkbox', name, value: 'yes', checked: isChecked }), h('span', {}, h('strong', {}, words), h('span', {}, meaning)));
export const button = (words: string, options: { isMain?: boolean; name?: string; value?: string } = {}): Html =>
  h('button', { type: 'submit', class: options.isMain ? 'main' : null, name: options.name ?? null, value: options.value ?? null }, words);
export const goTo = (href: string, words: string, isMain = false): Html => h('a', { class: isMain ? 'button main' : 'button', href }, words);
export const buttons = (...all: (Html | null)[]): Html => h('div', { class: 'buttons' }, all);
export const form = (action: string, ...inside: (Html | null)[]): Html => h('form', { method: 'post', action }, inside);
export const say = (...words: (Html | string)[]): Html => h('p', {}, words);
export const soft = (...words: (Html | string)[]): Html => h('p', { class: 'soft' }, words);
/** Read out at once, because it answers what the person has just done. */
export const problemNote = (words: string): Html => h('div', { class: 'note problem', role: 'alert', id: 'wrong' }, h('p', {}, words));
export const note = (kind: 'plain' | 'warning', ...inside: Html[]): Html => h('div', { class: kind === 'plain' ? 'note' : 'note warning' }, inside);

/** Something to take along: it can be marked, and copied with one button. */
export const toCopy = (id: string, label: string, value: string): Html => h('div', { class: 'card' },
  h('label', { class: 'field', for: id }, label),
  h('textarea', { id, class: 'code', readonly: true, rows: 3, spellcheck: 'false' }, value),
  h('div', { class: 'buttons' }, h('button', { type: 'button', 'data-copy': id, 'data-done': t('Copied') }, t('Copy'))));
