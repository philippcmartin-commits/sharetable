/** Colours for text, hovering, focus and borders out of the one that somebody chose, so that everything stays readable (WCAG 2.2 AA). */
export type Mode = 'light' | 'dark';
type Rgb = readonly [number, number, number];
/** The same as in `tokens.css`, which `tools/check-web.ts` compares. */
export const GROUNDS: Readonly<Record<Mode, { ground: string; surface: string; raised: string; hover: string; ink: string; inkSoft: string; lineControl: string }>> = {
  light: { ground: '#f3f5f2', surface: '#ffffff', raised: '#ffffff', hover: '#e6ebe5', ink: '#18201b', inkSoft: '#536058', lineControl: '#7d897f' },
  dark: { ground: '#121714', surface: '#1a201d', raised: '#232a26', hover: '#2a322d', ink: '#e8eee9', inkSoft: '#a3b0a7', lineControl: '#75837a' },
};
const [WHITE, BLACK] = ['#ffffff', '#000000'];
export const [TEXT, CONTROL] = [4.5, 3];

const parse = (colour: string): Rgb => [1, 3, 5].map((at) => Number.parseInt(colour.slice(at, at + 2), 16)) as unknown as Rgb;
const write = (rgb: readonly number[]): string => `#${rgb.map((one) => Math.round(one).toString(16).padStart(2, '0')).join('')}`; // no text
/** `share` of the second colour. */
export function mix(one: string, other: string, share: number): string {
  const [from, to] = [parse(one), parse(other)];
  return write(from.map((value, index) => value + ((to[index] ?? 0) - value) * share));
}
function brightness(colour: string): number {
  const [red, green, blue] = parse(colour).map((value) => { const part = value / 255; return part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4; }) as unknown as Rgb;
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}
/** From 1 (the same) to 21 (black on white). */
export function contrast(one: string, other: string): number {
  const [a, b] = [brightness(one), brightness(other)];
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}
const stands = (colour: string, on: readonly string[], least: number): boolean => on.every((ground) => contrast(colour, ground) >= least);
/** The colour itself, or as little of `towards` in it as is needed until it stands out from all of `on`. */
function until(colour: string, towards: string, isEnough: (colour: string) => boolean): string {
  if (isEnough(colour)) return colour;
  let [low, high] = [0, 1];
  while (high - low > 1 / 256) { const middle = (low + high) / 2; if (isEnough(mix(colour, towards, middle))) high = middle; else low = middle; }
  return mix(colour, towards, high);
}

interface Shades { /** Filled buttons, the focus, what is chosen. */ accent: string; hover: string; /** On these two. */ on: string; soft: string; /** On `soft`. */ ink: string; /** Links. */ text: string }
/** `ground`: what stands behind everything, if it isn't the one of the app. */
export function shadesOf(chosen: string, mode: Mode, ground = GROUNDS[mode].ground): Shades {
  const { surface, raised, hover: hovered } = GROUNDS[mode];
  const [behind, away] = [[ground, GROUNDS[mode].ground, surface, raised], mode === 'light' ? BLACK : WHITE];
  const accent = until(chosen, away, (one) => stands(one, behind, CONTROL));
  const on = contrast(WHITE, accent) >= TEXT ? WHITE : BLACK;
  // Away from the text on it first. Where that would no longer stand out from the page, the other way, but less.
  const isGood = (one: string): boolean => contrast(on, one) >= TEXT && stands(one, behind, CONTROL);
  const hover = [0.18, 0.12, 0.08, 0.04].flatMap((share) => [mix(accent, on === WHITE ? BLACK : WHITE, share), mix(accent, on, share)]).find(isGood) ?? accent;
  // On a background of its own it has to be seen as well.
  const under = ground === GROUNDS[mode].ground ? surface : ground;
  const most = mode === 'light' ? 0.13 : 0.2;
  const soft = [most * 1.3, most, most / 2].slice(under === surface ? 1 : 0).map((share) => mix(under, chosen, share)).find((one) => stands(GROUNDS[mode].ink, [one], TEXT)) ?? under;
  const everywhere = [...behind, hovered];
  return { accent, hover, on, soft, ink: until(chosen, away, (one) => stands(one, [soft, ...everywhere], TEXT)), text: until(chosen, away, (one) => stands(one, everywhere, TEXT)) };
}
/** A colour behind the page, as much of it as leaves text and controls on it readable. */
export function groundOf(chosen: string, mode: Mode): string {
  const { inkSoft, ink, lineControl } = GROUNDS[mode];
  return until(chosen, mode === 'light' ? WHITE : BLACK, (one) => stands(inkSoft, [one], TEXT) && stands(ink, [one], TEXT) && stands(lineControl, [one], CONTROL));
}
