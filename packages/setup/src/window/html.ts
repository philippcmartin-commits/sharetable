/** A piece of a page. Everything else that gets into one is text, whatever signs it has. */
export class Html { readonly text: string; constructor(text: string) { this.text = text; } }
type Child = Html | string | number | null | false | readonly Child[];
type Attributes = Readonly<Record<string, string | number | boolean | null>>;

const EMPTY = new Set(['input', 'meta', 'link', 'br', 'hr']);
const escapeHtml = (text: string): string => text.replace(/[<>&"']/g, (sign) => `&#${sign.charCodeAt(0)};`);
const inside = (child: Child): string => {
  if (child === null || child === false) return '';
  if (child instanceof Html) return child.text;
  return typeof child === 'string' || typeof child === 'number' ? escapeHtml(String(child)) : child.map(inside).join('');
};

/** `h('a', { href }, 'words')`. An attribute that is `null` or `false` is left out, `true` stands alone. */
export function h(tag: string, attributes: Attributes, ...children: Child[]): Html {
  const given = Object.entries(attributes).map(([name, value]) => (value === null || value === false ? '' : value === true ? ` ${name}` : ` ${name}="${escapeHtml(String(value))}"`)).join('');
  return new Html(`<${tag}${given}>${EMPTY.has(tag) ? '' : `${inside(children)}</${tag}>`}`);
}
