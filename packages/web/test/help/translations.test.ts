import type { Words } from '@sharetable/shared';
import de from '@sharetable/words/web/de';
import fr from '@sharetable/words/web/fr';
import { describe, expect, it } from 'vitest';
import { bodyOf, loadTexts, searchTopics, TOPICS } from '../../src/help/topics.ts';
import type { HelpTexts } from '../../src/help/topics.ts';
import { blocksOf } from '@sharetable/shared';

const ENGLISH = await loadTexts('en');
const bare = (text: string): string => text.replace(/\|[a-z ]+$/, '');
/** Every translation of each text of the app, by the text without what says which meaning it has. */
function wordsBy(words: Words): Map<string, string[]> {
  const found = new Map<string, string[]>();
  for (const [text, said] of Object.entries(words)) found.set(bare(text), [...found.get(bare(text)) ?? [], ...(typeof said === 'string' ? [said] : Object.values(said))]);
  return found;
}
/** Keys as the app calls them, and as they are written on a keyboard. */
const KEYS: Readonly<Record<string, readonly [german: string, french: string]>> = {
  Alt: ['Alt', 'Alt'], Arrows: ['Pfeiltasten', 'Flèches'], Backspace: ['Rücktaste', 'Retour arrière'], Ctrl: ['Strg', 'Ctrl'], Delete: ['Entf', 'Suppr'], Down: ['Pfeil runter', 'Bas'],
  End: ['Ende', 'Fin'], Enter: ['Enter', 'Entrée'], Escape: ['Escape', 'Échap'], Home: ['Pos1', 'Début'], PageDown: ['Bild ab', 'Page suivante'], PageUp: ['Bild auf', 'Page précédente'],
  Shift: ['Umschalt', 'Maj'], Space: ['Leertaste', 'Espace'], Tab: ['Tab', 'Tab'], Up: ['Pfeil hoch', 'Haut'],
};
/** Bold because it matters, and nowhere on the screen. */
const EMPHASIS: ReadonlySet<string> = new Set([
  'bases', 'workspaces', 'tables', 'record', 'field', 'views', 'filter', 'snapshot', 'backup', 'source', 'copy', 'every', 'dashboard', '@',
  'comes along', 'links', 'stays with the original', 'airtable', 'baserow', 'zip file of sharetable',
]);
const boldIn = (text: string): string[] => [...text.matchAll(/\*\*([^*\n]+)\*\*/g)].map(([, bold]) => (bold ?? '').replace(/\s?:$/, ''));
const codeIn = (text: string): string[] => [...text.matchAll(/`([^`\n]+)`/g)].map(([, code]) => code ?? '').sort();
/** What a text is made of, without its words. */
const shapeOf = (text: string): string[] => blocksOf(bodyOf(text)).map((block) => (block.as === 'heading' ? `heading ${block.level}` : block.as === 'list' ? `list of ${block.items.length}` : block.as));
const count = (text: string): number => bodyOf(text).trim().split(/\s+/).length;

const LANGUAGES: readonly (readonly [string, Words, HelpTexts, 0 | 1])[] = [['de', de, await loadTexts('de'), 0], ['fr', fr, await loadTexts('fr'), 1]];
describe.each(LANGUAGES)('the help in %s', (language, words, texts, at) => {
  const known = wordsBy(words);
  const title = (english: string): string | undefined => known.get(english)?.[0];
  it.each(TOPICS.map(({ id }) => id))('%s', (id) => {
    const [english, text] = [ENGLISH.get(id) ?? '', texts.get(id) ?? ''];
    const name = TOPICS.find((one) => one.id === id)?.title ?? '';
    expect(text.split('\n').slice(0, 2)).toEqual([`# ${title(name)}`, '']);
    expect(shapeOf(text)).toEqual(shapeOf(english));
    expect(count(text)).toBeLessThanOrEqual(Math.max(count(english) * 1.25, 100));
    expect(count(text)).toBeGreaterThan(count(english) * 0.7);

    // Buttons and places are called what the app calls them.
    const bold = boldIn(text).map((one) => one.toLowerCase());
    const missing = boldIn(english).filter((one) => {
      if (one.split('+').every((key) => key in KEYS || /^([A-Z]|F\d{1,2})$/.test(key)) && bold.includes(one.split('+').map((key) => KEYS[key]?.[at] ?? key).join('+').toLowerCase())) return false;
      const said = [one, `${one}.`, `${one[0]?.toUpperCase()}${one.slice(1)}`].flatMap((way) => known.get(way) ?? []);
      return !EMPHASIS.has(one.toLowerCase()) && !said.some((way) => bold.includes(way.toLowerCase()) || bold.includes(way.toLowerCase().replace(/\.$/, '')));
    });
    expect(missing).toEqual([]);
    expect(boldIn(text)).toHaveLength(boldIn(english).length);
    // The same for what it says, which stands in quotation marks.
    const quoted = [...english.replaceAll(/`[^`\n]*`/g, '').matchAll(/"([^"\n]+)"/g)].flatMap(([, said = '']) => known.get(said) ?? known.get(`${said}.`) ?? []);
    expect(quoted.filter((said) => !text.includes(said.replace(/\.$/, '')))).toEqual([]);

    // "See *Name of the topic*" leads to a topic that is called so.
    for (const { title: topic } of TOPICS) expect(text.split(`*${title(topic)}*`).length, topic).toBeGreaterThanOrEqual(english.split(` *${topic}*`).length);
    // The signs of the language, with a narrow space where French has one.
    expect(text.replace(/`[^`\n]*`|<!--.*-->/g, 'code')).not.toMatch(language === 'de' ? /["”«»']/ : /["“”„']|«(?!\u202f)|(?<!\u202f)(?:[;!?»]|:(?=[\s*]))/);
  });
  it('is searched in its own words, however its accents and apostrophes are typed', () => {
    const found = (search: string): string[] => searchTopics(TOPICS, texts, search).map(({ id }) => id);
    expect(found(['Anführungszeichen', 'guillemet'][at] ?? '')).toContain('csv');
    expect(found(['ANFUHRUNGSZEICHEN', 'l\'aperçu'][at] ?? '')).toContain('csv');
    expect(found(texts.get('csv')?.slice(-18, -6) ?? '')).toEqual([]);
  });
});
