/** The beginning of a text, never with half of an emoji at its end: a name with one is refused everywhere. */
export const cutShort = (text: string, longest: number): string => text.slice(0, longest).replace(/[\uD800-\uDBFF]$/, '');
