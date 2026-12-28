import { expect, it } from 'vitest';
import { Search } from '../../src/automation/scripts/search.ts';

let state = 11;
const random = (max: number): number => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return Math.floor((state / 2 ** 32) * max); };
const some = (length: number, letters: string): string => Array.from({ length }, () => letters[random(letters.length)]).join('');
/** The slow way: every place against every text, letter by letter. */
function slowly(text: string, forms: readonly string[]): string {
  const hidden = new Set<number>();
  for (let at = 0; at < text.length; at += 1) for (const form of forms) {
    if (text.startsWith(form, at)) for (let one = at; one < at + form.length; one += 1) hidden.add(one);
  }
  return [...text].map((letter, at) => (hidden.has(at) ? '#' : letter)).join('').replace(/#+/g, '#');
}

it.each([['two letters, so that they overlap in every way', 'ab', 8, 14], ['usual letters', 'abcdefghijklmnop', 8, 90], ['the sign of a cut in the secret itself', 'abc…', 8, 20]])('finds the same as a comparison of every place: %s', (_, letters, least, most) => {
  for (let round = 0; round < 300; round += 1) {
    const forms = Array.from({ length: 1 + random(4) }, () => some(least + random(most - least), letters));
    const search = new Search(forms.map((form) => ({ form, label: '#' })));
    const parts = Array.from({ length: 12 }, () => { const form = forms[random(forms.length)] ?? ''; return [form, form.slice(0, random(form.length)), `${form.slice(0, random(form.length))}…`, some(random(20), letters)][random(4)]; });
    const text = parts.join('');
    // Two that touch have a label each here.
    expect(search.replace(text).replace(/#+/g, '#'), JSON.stringify([forms, text])).toBe(slowly(text, forms));
  }
});
