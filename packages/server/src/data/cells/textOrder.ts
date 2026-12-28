const collator = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });

/** `plain`: comparing these by code unit gives the order of the collator, about ten times faster. null: only the collator can tell. */
export interface TextKey { text: string; plain: string | null }

/** Everything stays below 256, because texts of such characters are compared fastest. */ const FIRST = 1;
const isDigit = (code: number): boolean => code >= 48 && code <= 57;
/** For each printable ASCII character and letters with accents one that stands at its place in the order of the collator. Letters of either case share one. */
const PLACES: readonly (string | undefined)[] = (() => {
  const characters = Array.from({ length: 95 }, (_, index) => String.fromCharCode(32 + index)).sort(collator.compare);
  const places: string[] = [];
  let place = FIRST;
  characters.forEach((character, index) => {
    if (index > 0 && collator.compare(characters[index - 1] ?? '', character) !== 0) place += 1;
    places[character.charCodeAt(0)] = String.fromCharCode(place);
  });
  // Letters with accents count like those without, as far as the collator says so.
  for (let code = 0xC0; code <= 0x17F; code += 1) {
    const letter = String.fromCharCode(code);
    const [bare = ''] = letter.normalize('NFD');
    if (bare !== letter && collator.compare(bare, letter) === 0) places[code] = places[bare.charCodeAt(0)] ?? '';
  }
  return places;
})();
const NUMBER = PLACES[48] ?? '';
/** Beyond this, making the key costs more than it saves. */
const MAX_LENGTH = 300;

/** null for an empty text. */
export function textKey(text: string): TextKey | null {
  return text === '' ? null : { text, plain: text.length > MAX_LENGTH ? null : plainOf(text) };
}
function plainOf(text: string): string | null {
  let key = '';
  for (let at = 0; at < text.length; at += 1) {
    const place = PLACES[text.charCodeAt(at)];
    if (place === undefined) return null;
    if (!isDigit(text.charCodeAt(at))) { key += place; continue; }
    // A number counts as a whole: first how long it is, then its digits.
    let start = at;
    while (isDigit(text.charCodeAt(at + 1))) at += 1;
    while (start <= at && text.charCodeAt(start) === 48) start += 1;
    key += NUMBER + String.fromCharCode(FIRST + at + 1 - start) + text.slice(start, at + 1);
  }
  return key;
}

export function compareTexts(a: TextKey, b: TextKey): number {
  if (a.plain === null || b.plain === null) return collator.compare(a.text, b.text);
  return a.plain < b.plain ? -1 : a.plain > b.plain ? 1 : 0;
}
