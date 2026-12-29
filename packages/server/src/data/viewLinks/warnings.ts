import { t, tCount } from '@toastable/shared';
import type { Id } from '@toastable/shared';
import { quoted } from '../../language/said.ts';
import type { BaseSchema } from '../memory/schema.ts';
import { prepared } from '../memory/statements.ts';
import type { RecordStore } from '../records/store.ts';
import type { Builder } from '../structure/request.ts';
import { pagesTouched, publishingMeans } from './approvals.ts';
import type { Touched, Way } from './approvals.ts';

type Asking = Pick<Builder, 'may'> & { gate: Pick<Builder['gate'], 'userId'> };
interface LinkWarnings { shown: string[]; leftOut: string[] }

/** What a change of tables and fields means for people who look at pages by link. The same check as when it is saved (`settleApprovals`), so the two can't contradict each other. */
export function linkWarnings(store: RecordStore, asking: Asking, before: BaseSchema, after: BaseSchema, way: Way = 'changed'): LinkWarnings {
  const touched = pagesTouched(store, before, after, way, asking.gate.userId);
  return way === 'back' ? { shown: [], leftOut: leftOutNow(store, asking, touched) } : inWords(store, asking, touched);
}
/** The same for a page, if it is published as `text`. */
export function publishWarnings(store: RecordStore, asking: Asking, schema: BaseSchema, pageId: Id<'page'>, text: string): string[] {
  const means = publishingMeans(store, schema, pageId, text, asking.gate.userId);
  switch (means) {
    case 'shown': return [t('Whoever has a link to this page sees at once what it shows then. A link knows no groups, so their limits don’t count there.')];
    case 'leftOut': return [t('This page is left out of its links then, until somebody who may share it looks at it and confirms it.')];
    case 'otherKind': return [t('This page is left out of its links then, because they don’t show a page of this kind.')];
    default: return [];
  }
}

/** Whoever may share it has said yes by changing it, unless strangers could change more afterwards. */
const isYes = (store: RecordStore, asking: Asking, { interfaceId, opensMore }: Touched): boolean => !opensMore && store.mayShare(asking.gate.userId, interfaceId);

function inWords(store: RecordStore, asking: Asking, touched: readonly Touched[]): LinkWarnings {
  const shown = touched.filter((one) => isYes(store, asking, one));
  const { known, unknown } = apart(asking, touched.filter((one) => !isYes(store, asking, one)));
  return {
    shown: shown.length === 0 ? [] : [tCount(shown.length, 'Everybody with a link to the page {pages} sees at once what this shows then.',
      'Everybody with a link to the pages {pages} sees at once what this shows then.', named(store, shown))],
    leftOut: [
      ...(known.length > 0 ? [tCount(known.length, 'The page {pages} is left out of its links then, until somebody who may share it looks at it and confirms it.',
        'The pages {pages} are left out of their links then, until somebody who may share them looks at them and confirms them.', named(store, known))] : []),
      ...(unknown > 0 ? [t('A page that you can’t see is left out of its links then, until somebody who may share it confirms it.')] : []),
    ],
  };
}
/** After something came back, whoever brought it. */
export function leftOutNow(store: RecordStore, asking: Asking, touched: readonly Touched[]): string[] {
  const { known, unknown } = apart(asking, touched);
  return [
    ...(known.length > 0 ? [tCount(known.length, 'The page {pages} is left out of its links now, until somebody who may share it looks at it and confirms it.',
      'The pages {pages} are left out of their links now, until somebody who may share them looks at them and confirms them.', named(store, known))] : []),
    ...(unknown > 0 ? [t('A page that you can’t see is left out of its links now, until somebody who may share it confirms it.')] : []),
  ];
}
/** After a change of a rule for everyone. */
export function changedNow(store: RecordStore, asking: Asking, touched: readonly Touched[]): string[] {
  const shown = touched.filter((one) => isYes(store, asking, one));
  return [
    ...(shown.length > 0 ? [tCount(shown.length, 'Everybody with a link to the page {pages} sees now what this changed.', 'Everybody with a link to the pages {pages} sees now what this changed.', named(store, shown))] : []),
    ...leftOutNow(store, asking, touched.filter((one) => !isYes(store, asking, one))),
  ];
}
function apart({ may }: Asking, touched: readonly Touched[]): { known: Touched[]; unknown: number } {
  const known = touched.filter(({ interfaceId }) => may('record.read', { level: 'interface', id: interfaceId }));
  return { known, unknown: touched.length - known.length };
}
const named = (store: RecordStore, pages: readonly Touched[]) => ({ pages: quoted(pages.map(({ pageId }) => String(prepared(store.db, 'SELECT name FROM pages WHERE id = ?').get(pageId)?.['name'] ?? ''))) });
