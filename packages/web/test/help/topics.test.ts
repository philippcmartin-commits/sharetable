import { describe, expect, it } from 'vitest';
import { APP_PATH } from '@sharetable/shared';
import { pathOf, placeFrom } from '../../src/state/place.ts';
import type { Place } from '../../src/state/place.ts';
import { bodyOf, GROUPS, loadTexts, searchTopics, TOPICS } from '../../src/help/topics.ts';

const TEXTS = await loadTexts('en');
const textOf = ({ id }: { id: string }): string => TEXTS.get(id) ?? '';

const wordsOf = (text: string): string[] => text.toLowerCase().match(/[a-z][a-z'-]{3,}/g) ?? [];
const wordCount = (text: string): number => text.trim().split(/\s+/).length;

describe('the topics of the help page', () => {
  it('has a title in the first line of each file, and the list says the same', () => {
    for (const topic of TOPICS) {
      const [first, ...rest] = textOf(topic).split('\n');
      expect(first, `${topic.id} begins with its title`).toMatch(/^# \S.*$/);
      expect(first?.slice(2), `${topic.id} has the title of the list`).toBe(topic.title);
      expect(rest[0], `${topic.id} has an empty line after the title`).toBe('');
    }
  });

  it('has between 100 and 400 words in each topic', () => {
    for (const topic of TOPICS) {
      const count = wordCount(textOf(topic));
      expect(count, `${topic.id} has ${count} words`).toBeGreaterThanOrEqual(100);
      expect(count, `${topic.id} has ${count} words`).toBeLessThanOrEqual(400);
    }
  });

  it('lists every file of the folder, and no file is missing from the list', () => {
    expect([...TEXTS.keys()].sort()).toEqual([...TOPICS].map(({ id }) => id).sort());
  });

  it('gives every topic one of the three groups, and every group has a topic', () => {
    const names = new Set(GROUPS.map(({ who }) => who));
    for (const topic of TOPICS) expect(names.has(topic.who), `${topic.id} has a group`).toBe(true);
    for (const { who, name } of GROUPS) expect(TOPICS.some((topic) => topic.who === who), `${name} has a topic`).toBe(true);
  });

  it('leads every /help link to a topic', () => {
    for (const topic of TOPICS) {
      for (const found of textOf(topic).matchAll(/\]\((\/help\/[^)\s]*)\)/g)) {
        expect(found[1], `${topic.id} links to ${found[1]}`).toBe(`/help/${TOPICS.find(({ id }) => id === found[1]?.slice(6))?.id ?? ''}`);
      }
    }
  });

  it('points every “see *Name of the topic*” at a title of the list', () => {
    const titles = TOPICS.map(({ title }) => title);
    for (const topic of TOPICS) {
      for (const found of textOf(topic).matchAll(/see \*([^*\n]+)\*/g)) {
        expect(titles, `${topic.id} points at ${found[1]}`).toContain(found[1]);
      }
    }
  });

  it('has no table, no HTML, and names Airtable only where a base is moved in from there', () => {
    for (const topic of TOPICS) {
      expect(textOf(topic).split('\n').filter((line) => /^\s*\|/.test(line)), `${topic.id} has a table`).toEqual([]);
      expect(textOf(topic), `${topic.id} has HTML`).not.toMatch(/<\/?[a-zA-Z][^>]*>/);
      if (topic.id !== 'moving-in') expect(textOf(topic), `${topic.id} names Airtable`).not.toMatch(/airtable/i);
    }
  });

  it('finds a word that only stands in a text, not in a title', () => {
    // A word that stands in exactly one text and in no title at all; the search looks in titles and texts.
    const inTexts = new Map<string, string[]>();
    for (const topic of TOPICS) {
      for (const word of new Set(wordsOf(textOf(topic)))) inTexts.set(word, [...(inTexts.get(word) ?? []), topic.id]);
    }
    const titles = new Set(TOPICS.flatMap(({ title }) => wordsOf(title)));
    const first = [...inTexts]
      .filter(([word, where]) => !titles.has(word) && where.length === 1)
      .map(([word, [where]]) => ({ word, where }))
      .sort((one, other) => one.word.localeCompare(other.word))
      .find(({ word }) => searchTopics(TOPICS, TEXTS, word).length === 1);
    if (first === undefined) throw new Error('no word of one text finds exactly one topic');
    expect(searchTopics(TOPICS, TEXTS, first.word.toUpperCase()).map(({ id }) => id)).toEqual([first.where]);
    expect(searchTopics(TOPICS, TEXTS, 'nothing matches these words zzz')).toEqual([]);
    expect(searchTopics(TOPICS, TEXTS, ' ')).toEqual(TOPICS);
  });

  it('takes the title line away from the body', () => {
    for (const topic of TOPICS) expect(bodyOf(textOf(topic)).startsWith('## ')).toBe(false);
    expect(bodyOf('# Title\n\nText')).toBe('\nText');
    expect(bodyOf('# Titel\n\nText\n\n<!-- from 0123456789ab -->\n')).toBe('\nText\n');
    expect(bodyOf(textOf(TOPICS[0]))).not.toMatch(/^#/);
  });
});

describe('the address of the help page', () => {
  it('leads there and back, and the server knows it', () => {
    const places: Place[] = [{ page: 'help', topic: null }, ...TOPICS.map(({ id }): Place => ({ page: 'help', topic: id }))];
    for (const place of places) {
      const { pathname, hash, search } = new URL(pathOf(place), 'http://localhost');
      expect(placeFrom(pathname, hash, search), pathOf(place)).toEqual(place);
      expect(APP_PATH.test(pathname), pathname).toBe(true);
    }
  });

  it('knows the addresses of topics at the server, and refuses others', () => {
    expect(APP_PATH.test('/help')).toBe(true);
    expect(APP_PATH.test('/help/building-interfaces')).toBe(true);
    expect(APP_PATH.test('/help/not_a_topic')).toBe(false);
  });
});
