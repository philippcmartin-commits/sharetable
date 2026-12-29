import { describe, expect, it } from 'vitest';
import { CONTROL, contrast, groundOf, GROUNDS, shadesOf, TEXT } from '../../src/look/accent.ts';
import type { Mode } from '../../src/look/accent.ts';

const MODES: readonly Mode[] = ['light', 'dark'];
/** The same ones each time, so that a failure can be looked at. */
function colours(count: number): string[] {
  let seed = 20261228;
  const next = (): number => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed; };
  return Array.from({ length: count }, () => `#${(next() % 0x1000000).toString(16).padStart(6, '0')}`);
}
const SOME = [...colours(500), '#000000', '#ffffff', '#808080', '#ffff00', '#0000ff', '#ff0000', '#00ff00', '#777777', '#767676'];

it('contrast is what everybody calculates', () => {
  expect(contrast('#ffffff', '#000000')).toBe(21);
  expect(contrast('#767676', '#ffffff')).toBeCloseTo(4.54, 2);
});

describe.each(MODES)('500 colours, %s', (mode) => {
  const { ground, surface, raised, hover, ink, inkSoft, lineControl } = GROUNDS[mode];
  it('keep text at 4.5 to 1 and controls at 3 to 1, on every ground', () => {
    for (const colour of SOME) {
      const behind = [ground, surface, raised];
      const shades = shadesOf(colour, mode);
      const worst = (one: string, on: readonly string[]): number => Math.min(...on.map((other) => contrast(one, other)));
      const found = {
        colour, onButton: worst(shades.on, [shades.accent, shades.hover]) >= TEXT, button: worst(shades.accent, behind) >= CONTROL, hovered: worst(shades.hover, behind) >= CONTROL,
        links: worst(shades.text, [...behind, hover]) >= TEXT, chosen: worst(shades.ink, [shades.soft, ...behind, hover]) >= TEXT, onSoft: worst(ink, [shades.soft]) >= TEXT,
      };
      expect(found).toEqual({ colour, onButton: true, button: true, hovered: true, links: true, chosen: true, onSoft: true });
    }
  });
  it('can stand behind a page, with everything on it still readable', () => {
    for (const colour of SOME) {
      const own = groundOf(colour, mode);
      expect([colour, contrast(ink, own) >= TEXT, contrast(inkSoft, own) >= TEXT, contrast(lineControl, own) >= CONTROL]).toEqual([colour, true, true, true]);
      for (const accent of [colour, '#17614a', '#ffcc00']) {
        const shades = shadesOf(accent, mode, own);
        expect([colour, accent, contrast(shades.accent, own) >= CONTROL, contrast(shades.text, own) >= TEXT, contrast(shades.on, shades.hover) >= TEXT,
          contrast(shades.ink, shades.soft) >= TEXT, contrast(shades.ink, own) >= TEXT, contrast(ink, shades.soft) >= TEXT]).toEqual([colour, accent, true, true, true, true, true, true]);
      }
    }
  });
});

it('leaves a colour alone that is good as it is', () => {
  expect(shadesOf('#17614a', 'light')).toMatchObject({ accent: '#17614a', text: '#17614a', on: '#ffffff' });
  expect(groundOf('#ffffff', 'light')).toBe('#ffffff');
});
