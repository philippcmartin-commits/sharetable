import { describe, expect, it } from 'vitest';
import { contrast, GROUNDS } from '../../src/look/accent.ts';
import { styleOf } from '../../src/look/style.ts';
import { colourFrom } from '../../src/looks/ColourChoice.tsx';
import { READY } from '../../src/looks/ready.ts';

const tokens = (look: Parameters<typeof styleOf>[0], options?: Parameters<typeof styleOf>[1]) => styleOf(look, options) as Record<string, string>;
const pair = (value = ''): string[] => value.match(/#[0-9a-f]{6}/g) ?? [];
describe('the look on the screen', () => {
  it('changes nothing without one', () => {
    expect(styleOf(undefined)).toBeUndefined();
    expect(styleOf({})).toEqual({ color: 'var(--ink)' });
    expect(styleOf({ background: 'plain' })).toEqual({ color: 'var(--ink)' });
  });
  it('sets only what was asked for', () => {
    expect(styleOf({ corners: 'square', scheme: 'dark' })).toEqual({ '--round': '0', '--round-l': '0', colorScheme: 'dark', color: 'var(--ink)' });
    expect(Object.keys(tokens({ accent: '#d99a00' }))).toEqual(['--accent', '--accent-hover', '--on-accent', '--accent-soft', '--accent-ink', '--accent-text', 'color']);
  });
  it('keeps the text on a background readable, whichever colour it has', () => {
    for (const background of ['#777777', '#000000', '#ffffff', '#ff0000', '#00ff00', '#141d33']) {
      const [light = '', dark = light] = pair(tokens({ background })['--ground']);
      expect([contrast(light, GROUNDS.light.ink) >= 4.5, contrast(dark, GROUNDS.dark.ink) >= 4.5]).toEqual([true, true]);
    }
  });
  it('leaves a background behind a card as it was chosen, in the light', () => {
    expect(pair(tokens({ background: '#777777' }, { isBehindCard: true })['--ground'])[0]).toBe('#777777');
  });
});
describe('choosing', () => {
  it('reads colours as people write them', () => {
    expect(['#1F7A5C', '1f7a5c', '#abc', ' #000000 ', 'red', '#12345', ''].map(colourFrom)).toEqual(['#1f7a5c', '#1f7a5c', '#aabbcc', '#000000', null, null, null]);
  });
  it('has eight ready looks, each another one', () => { expect(new Set(READY.map(({ look }) => JSON.stringify(look))).size).toBe(8); });
});
