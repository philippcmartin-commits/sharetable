import type { Block, Inline } from '@sharetable/shared';

/**
 * The text of an automation's email in its two forms. HTML is only made here, out of the marks: everything that somebody wrote or that comes from a
 * record goes through `safe`, and no style, picture or script can get in.
 */
export const markedText = (blocks: readonly Block[]): string => blocks.map((block) => {
  switch (block.as) {
    case 'code': return block.text;
    case 'list': return block.items.map(({ inside, done }, index) => `${block.ordered ? `${index + 1}.` : '-'} ${done === null ? '' : done ? '[x] ' : '[ ] '}${plain(inside).replace(/\n/g, '\n  ')}`).join('\n');
    case 'quote': return plain(block.inside).split('\n').map((line) => `> ${line}`).join('\n');
    default: return plain(block.inside);
  }
}).join('\n\n');
const plain = (parts: readonly Inline[]): string => parts.map((part) => {
  if (typeof part === 'string') return part;
  switch (part.as) {
    case 'link': return part.address === part.text ? part.text : `${part.text} (${part.address.replace(/^mailto:/i, '')})`;
    case 'code': return part.text;
    case 'person': return `@[${part.id}]`;
    default: return plain(part.inside);
  }
}).join('');

/** A whole document, in the language nobody can know, so it names none. */
export const markedHtml = (blocks: readonly Block[]): string =>
  `<!doctype html>\n<html><head><meta charset="utf-8"></head><body style="font-family: sans-serif; font-size: 15px; line-height: 1.5">\n${blocks.map(blockHtml).join('\n')}\n</body></html>\n`; // no text

function blockHtml(block: Block): string {
  switch (block.as) {
    case 'code': return `<pre>${safe(block.text)}</pre>`;
    case 'heading': return `<h${block.level}>${inlineHtml(block.inside)}</h${block.level}>`;
    case 'quote': return `<blockquote>${inlineHtml(block.inside)}</blockquote>`;
    case 'list': {
      const tag = block.ordered ? 'ol' : 'ul';
      return `<${tag}>${block.items.map(({ inside, done }) => `<li>${done === null ? '' : done ? '&#9745; ' : '&#9744; '}${inlineHtml(inside)}</li>`).join('')}</${tag}>`;
    }
    default: return `<p>${inlineHtml(block.inside)}</p>`;
  }
}
const TAGS = { bold: 'strong', italic: 'em', struck: 's' } as const;
const inlineHtml = (parts: readonly Inline[]): string => parts.map((part) => {
  if (typeof part === 'string') return safe(part);
  switch (part.as) {
    case 'link': return `<a href="${safe(part.address)}">${safe(part.text)}</a>`;
    case 'code': return `<code>${safe(part.text)}</code>`;
    case 'person': return safe(`@[${part.id}]`);
    default: return `<${TAGS[part.as]}>${inlineHtml(part.inside)}</${TAGS[part.as]}>`;
  }
}).join('');
const SIGNS: Readonly<Record<string, string>> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', '\'': '&#39;' };
const safe = (text: string): string => text.replace(/[&<>"']/g, (sign) => SIGNS[sign] ?? '').replace(/\r?\n/g, '<br>\n');
