import type { ReadCell } from '@sharetable/shared';
import { itemsOf } from './look.ts';
import type { Look } from './look.ts';

const allowed = (text: string, ...protocols: string[]): string | null => { try { const { protocol, href } = new URL(text); return protocols.includes(protocol) ? href : null; } catch { return null; } };
/** Where a text leads, only if the address can't run anything. null: show it as text. */
export function addressIn(text: string, look: Look): string | null {
  switch (look.as) {
    case 'email': return /^[^\s@]+@[^\s@]+$/.test(text) ? `mailto:${encodeURIComponent(text).replace('%40', '@')}` : null;
    case 'phone': return /^[+\d][\d\s()/.-]{2,}$/.test(text) ? `tel:${text.replace(/[^+\d]/g, '')}` : null;
    case 'url': return allowed(/^[a-z][a-z\d+.-]*:/i.test(text) ? text : /^[^\s/]+\.[^\s]+$/.test(text) ? `https://${text}` : '', 'https:', 'http:');
    // Only if all of it is one address that says what it is. A sentence with one in it stays a sentence.
    case 'text': return look.isFound && /^(?:https?:\/\/\S+|mailto:[^\s@?]+@\S+)$/i.test(text) ? allowed(text, 'https:', 'http:', 'mailto:') : null;
    default: return null;
  }
}
/** The one address in a cell. null: there is none, or several. */
export function addressOf(value: ReadCell | undefined, look: Look): string | null {
  const [item, ...more] = itemsOf(value);
  return typeof item === 'string' && more.length === 0 ? addressIn(item, look) : null;
}
/** A page gets a tab of its own, a mail program doesn't need one. */
export const tabOf = (address: string): '_blank' | undefined => (/^https?:/.test(address) ? '_blank' : undefined);
