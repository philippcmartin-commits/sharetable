import type { PageConfig } from '@sharetable/shared';
import type { Database } from '../../db/open.ts';
import type { BaseSchema } from '../memory/schema.ts';
import { readConfig } from '../pages/stored.ts';
import { everyoneRules, fingerprintOf } from './fingerprint.ts';

/** `config` null: it isn't published, or it can't be read any more. Then nothing of it can have been approved. */
export type PageNow = { config: PageConfig; fingerprint: string } | { config: null; fingerprint: null };
const NOTHING: PageNow = { config: null, fingerprint: null };
/** So many texts for one state of a base. Above that they are worked out anew. */
const MOST = 500;

/**
 * What a page is follows from three things: the tables and fields, its text and the rules for everyone. So it is remembered for exactly these. A change of
 * tables or fields makes another schema object, and with the old one all goes that hangs on it; the rules are read each time and compared as they are.
 */
const known = new WeakMap<BaseSchema, { rules: string; pages: Map<string, PageNow> }>();

/** For the published text of a page. Good for this moment: the rules are read once, here. */
export function pagesNow(db: Database, schema: BaseSchema): (published: string | null) => PageNow {
  const rules = everyoneRules(db, schema.id);
  let kept = known.get(schema);
  if (kept?.rules !== rules.text) { kept = { rules: rules.text, pages: new Map() }; known.set(schema, kept); }
  const { pages } = kept;
  return (text) => {
    if (text === null) return NOTHING;
    const found = pages.get(text);
    if (found) return found;
    const config = readConfig(text);
    const page: PageNow = config ? { config, fingerprint: fingerprintOf(schema, config, rules) } : NOTHING;
    if (pages.size >= MOST) pages.clear();
    pages.set(text, page);
    return page;
  };
}
