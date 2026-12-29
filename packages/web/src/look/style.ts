import type { CSSProperties } from 'react';
import type { ShownLook } from '@toastable/shared';
import { groundOf, GROUNDS, mix, shadesOf } from './accent.ts';
import type { Mode } from './accent.ts';

/** What `tokens.css` begins with, for a background without a colour of its own. */
const OWN_ACCENT = '#17614a';
type Styled = Pick<ShownLook, 'accent' | 'background' | 'corners' | 'scheme'>;
const both = (of: (mode: Mode) => string): string => { const [light, dark] = [of('light'), of('dark')]; return light === dark ? light : `light-dark(${light}, ${dark})`; };
const TOKENS = [['accent', 'accent'], ['accent-hover', 'hover'], ['on-accent', 'on'], ['accent-soft', 'soft'], ['accent-ink', 'ink'], ['accent-text', 'text']] as const;
const ROUNDS = { square: ['0', '0'], slight: ['5px', '10px'], round: ['12px', '20px'] } as const;

/** The background that was asked for, still without a look at what stands on it. */
const wished = ({ accent = OWN_ACCENT, background }: Styled, mode: Mode): string | null =>
  (background === undefined || background === 'plain' ? null : background === 'soft' ? mix(GROUNDS[mode].ground, accent, mode === 'light' ? 0.14 : 0.18) : background);
/**
 * Sets the tokens anew for everything inside an element. `background` in it is up to that element. `isBehindCard`: nothing is written on the background itself,
 * so a colour may be as strong as somebody chose it. Only the dark takes the edge off.
 */
export function styleOf(look: Styled | null | undefined, { isBehindCard = false }: { isBehindCard?: boolean } = {}): CSSProperties | undefined {
  if (!look) return undefined;
  const { accent, corners, scheme } = look;
  const groundIn = (mode: Mode): string => {
    const wish = wished(look, mode);
    return wish === null ? GROUNDS[mode].ground : isBehindCard ? (mode === 'light' ? wish : mix(wish, '#000000', look.background === 'soft' ? 0 : 0.75)) : groundOf(wish, mode);
  };
  const tokens: Record<string, string> = {};
  if (accent) {
    const shade = { light: shadesOf(accent, 'light', isBehindCard ? undefined : groundIn('light')), dark: shadesOf(accent, 'dark', isBehindCard ? undefined : groundIn('dark')) };
    for (const [token, key] of TOKENS) tokens[`--${token}`] = both((mode) => shade[mode][key]);
  }
  if (wished(look, 'light') !== null) tokens['--ground'] = both(groundIn);
  if (corners) [tokens['--round'], tokens['--round-l']] = ROUNDS[corners];
  // The text of the page has got its colour from further out, where the scheme can be another one.
  return { ...tokens, ...(scheme ? { colorScheme: scheme } : {}), color: 'var(--ink)' } as CSSProperties;
}
