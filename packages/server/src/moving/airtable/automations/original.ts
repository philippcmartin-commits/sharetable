import { phrase } from '@sharetable/shared';
import { isLoose } from '../loose.ts';

/** How something was there, for the report and for the note of a step. `leftOut`: a key or a header stood in it. */
interface Original { original: unknown; leftOut: boolean }
/** For the sentence before an original that lacks something. */
export const KEYS_LEFT_OUT = phrase('Headers and what looks like a key are left out of the original');

const GONE = '(left out)';
const DEEPEST = 60;
const HEADERS = /headers?$/i;
/** Names of settings whose values nobody else may read. */
const SECRET = /token|secret|passw|pwd|passphrase|credential|cookie|signature|bearer|auth(?!or)|(?:api|access|private|signing|license)[-_ ]?key/i;
const NAMED_BY = ['name', 'key', 'label', 'id'] as const;

/** An ID of Airtable is no key. It names a table, a field or a step, and without it nobody could read the original. */
const ID = /^[a-z]{3}[A-Za-z0-9]{14}$/;
const KEY_PREFIX = /^(?:pat|key|sk|pk|gh[a-z]|xox)/;
const ADDRESS = /\bhttps?:\/\/[^\s"'<>]+/gi;
const AFTER_SCHEME = /\b(Bearer|Basic)\s+\S+/gi;
const WITH_PREFIX = /\b(?:sk|pk|rk|gh[a-z]|xox[a-z]|github_pat|glpat|whsec|AKIA|eyJ)[-_A-Za-z0-9.]{12,}/g;
/** Letters and digits without a gap, longer than a word: random, as far as anybody can tell. */
const RANDOM = /[A-Za-z0-9]{16,}|[A-Za-z0-9_-]{24,}/g;

/** Without keys, whatever the step is. `name`: of the setting that it stood in. Texts, tables, fields and the kind of a step stay. */
export function originalOf(value: unknown, name = ''): Original {
  let leftOut = false;
  const gone = (): string => { leftOut = true; return GONE; };
  const looksRandom = (text: string): boolean => /[A-Za-z]/.test(text) && (text.match(/\d/g)?.length ?? 0) >= 2 && (!ID.test(text) || KEY_PREFIX.test(text));
  const inText = (text: string): string => text.replace(ADDRESS, inAddress).replace(AFTER_SCHEME, (_, scheme: string) => `${scheme} ${gone()}`).replace(WITH_PREFIX, gone).replace(RANDOM, (part) => (looksRandom(part) ? gone() : part));
  // Whoever knows the address of a hook can use it, and a query often has a key in it.
  function inAddress(address: string): string {
    const url = URL.parse(address);
    if (!url) return gone();
    const isHook = /hook/i.test(url.host + url.pathname);
    if (url.username === '' && url.password === '' && url.search === '' && url.hash === '' && !isHook) return address;
    leftOut = true;
    return `${url.origin}${isHook ? '/' : url.pathname}${GONE}`;
  }
  const clean = (one: unknown, isSecret: boolean, depth: number): unknown => {
    if (depth > DEEPEST) return gone();
    if (Array.isArray(one)) return one.map((part) => clean(part, isSecret, depth + 1));
    if (isLoose(one)) {
      const names = NAMED_BY.some((key) => typeof one[key] === 'string' && SECRET.test(one[key]));
      return Object.fromEntries(Object.entries(one).map(([key, inside]) => {
        if (HEADERS.test(key) && inside !== null) return [key, gone()];
        return [inText(key), clean(inside, isSecret || SECRET.test(key) || (names && /^value/i.test(key)), depth + 1)];
      }));
    }
    if (isSecret && (typeof one === 'string' ? one !== '' : typeof one === 'number')) return gone();
    return typeof one === 'string' ? inText(one) : one;
  };
  const original = value === undefined ? undefined : HEADERS.test(name) ? gone() : clean(value, SECRET.test(name), 0);
  return { original, leftOut };
}
