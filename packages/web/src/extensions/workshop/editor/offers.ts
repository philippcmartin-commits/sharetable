import types from '@sharetable/extension-kit/extension.d.ts?raw';
import type { ExtensionManifest } from '@sharetable/shared';

type Needs = ExtensionManifest['needs'];
export interface Offer { label: string; /** Beside the name. */ detail: string; /** Longer, for the one that is chosen. */ info: string; kind: 'function' | 'type' | 'property' }

const plain = (comment: string | undefined): string => (comment ?? '').replace(/^\s*\*\s?/gm, '').replace(/\s+/g, ' ').trim();
/** What can be imported from `@sharetable/extension`, out of its own types. */
export const kitOffers = (text: string = types): Offer[] => [...text.matchAll(/(?:\/\*\*((?:(?!\*\/)[^])*)\*\/\s*)?export (function|type|interface) (\w+)([^\n]*)/g)].map(([, comment, kind, label = '', rest = '']) => (
  { label, kind: kind === 'function' ? 'function' : 'type', detail: kind === 'function' ? rest.replace(/;.*$/, '').slice(0, 120) : '', info: plain(comment) }));
// Names in code, no text.
const REACT: readonly Offer[] = ['useState', 'useEffect', 'useMemo', 'useRef', 'useCallback', 'useReducer', 'useId', 'Fragment'].map((label) => ({ label, detail: 'react', info: '', kind: 'function' }));

const fieldOffers = (needs: Needs): Offer[] => needs.tables.flatMap((table) => table.fields.map((field): Offer => ({ label: field.key, detail: `${table.label}: ${field.label}`, info: field.help, kind: 'property' })));
/** The keys of `extension.json`: they are all that the code can name. */
const keyOffers = (needs: Needs): Offer[] => [
  ...needs.tables.map((table): Offer => ({ label: table.key, detail: table.label, info: table.help, kind: 'property' })), ...fieldOffers(needs),
  ...needs.settings.map((setting): Offer => ({ label: setting.key, detail: setting.label, info: setting.help, kind: 'property' })),
];
const once = (all: readonly Offer[]): Offer[] => all.filter(({ label }, index) => all.findIndex((other) => other.label === label) === index);
/** What fits behind this line. `typed`: how many letters of it are there already. null: nothing of ours, the words of the language are enough. */
export function offersFor(line: string, needs: Needs | null, kit: readonly Offer[]): { typed: number; offers: Offer[]; isText: boolean } | null {
  const inFields = /\.fields\??\.(\w*)$/.exec(line);
  if (inFields) return needs && { typed: inFields[1]?.length ?? 0, offers: once(fieldOffers(needs)), isText: false };
  const inText = /(?:^|[^\\\w])(['"])([\w/-]*)$/.exec(line);
  // An even number before it: this one opens a text.
  if (inText && (line.slice(0, line.length - (inText[2]?.length ?? 0) - 1).split(inText[1] ?? '').length - 1) % 2 === 0) return needs && { typed: inText[2]?.length ?? 0, offers: once(keyOffers(needs)), isText: true };
  const word = /(?:^|[^\w.$'"])([A-Za-z_$][\w$]*)$/.exec(line);
  return word ? { typed: word[1]?.length ?? 0, offers: [...kit, ...REACT], isText: false } : null;
}
