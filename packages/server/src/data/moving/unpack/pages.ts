import { AppError, pageConfigSchema, phrase } from '@toastable/shared';
import type { DashboardItem, Id, PageConfig, PageSource, Parcel, Said } from '@toastable/shared';
import { asValue } from '../../../language/said.ts';
import type { PageRequest } from '../../pages/building.ts';
import { createInterface, createPage, updatePage } from '../../pages/pages.ts';
import { buttonsOf } from '../../pages/parts.ts';
import { publishPage } from '../../pages/publish.ts';
import { storedPage } from '../../pages/stored.ts';
import { Breaks } from '../pace.ts';
import { unfit } from './fieldInput.ts';
import { fittingName, fittingText, named } from './names.ts';
import { NOT_HERE, withKnownExtension } from './places.ts';
import type { Making } from './views.ts';

type There = Parcel['interfaces'][number];
interface ArrivedPage { id: Id<'page'>; interfaceId: Id<'interface'>; where: string; there: There['pages'][number]; draft: PageConfig }
interface ArrivedPages { interfaces: number; pages: ArrivedPage[]; /** Pages and automations that others may name. */ known: ReadonlySet<string> }
export const requestOf = ({ store, baseId, gate }: Making): PageRequest => ({ store, baseId, gate, gateAt: () => gate, may: () => true });

/**
 * Interfaces and the drafts of their pages, through the functions of a request. Pages name each other, so all are made without that first and get
 * the rest afterwards.
 */
export async function arrivePages(making: Making, interfaces: readonly There[], automationIds: readonly string[]): Promise<ArrivedPages> {
  const { renewal, left, progress } = making;
  const [request, breaks] = [requestOf(making), new Breaks()];
  const [seen, known, pages] = [new Set<string>(), new Set<string>(automationIds), [] as ArrivedPage[]];
  let count = 0;
  for (const there of interfaces) {
    const name = fittingName(there.name, 'Interface'); // no text
    if (seen.has(there.id)) { left.add({ where: name, what: 'interface', how: 'missing', why: phrase('Another interface has the same ID') }); continue; }
    seen.add(there.id);
    const interfaceId = createInterface(request, { name, description: fittingText(left, 'interface', name, there.description), picture: there.picture,
      look: renewal.inside(there.look), navigation: there.navigation }, () => undefined, renewal.id('interface', there.id));
    named(left, 'interface', name, there.name, name);
    count += 1;
    const own: ArrivedPage[] = [];
    for (const page of there.pages) {
      progress.check();
      await breaks.maybe();
      const pageName = fittingName(page.name, 'Page'); // no text
      const where = `${name} / ${pageName}`;
      const lose = (why: Said): void => { left.add({ where, what: 'page', how: 'missing', why, original: page.draft }); };
      if (seen.has(page.id)) { lose(phrase('Another page has the same ID')); continue; }
      seen.add(page.id);
      const parsed = pageConfigSchema.safeParse(renewal.inside(page.draft));
      if (!parsed.success) { lose(unfit(parsed.error)); continue; }
      const id = renewal.id('page', page.id);
      const problem = refusal(() => { createPage(request, interfaceId, { name: pageName, draft: onlyKnown(making, parsed.data, known) }, id); });
      if (problem !== null) { lose(problem); continue; }
      named(left, 'page', where, page.name, pageName);
      own.push({ id, interfaceId, where, there: page, draft: parsed.data });
    }
    for (const { id } of own) known.add(id);
    for (const page of own) {
      await breaks.maybe();
      const draft = onlyKnown(making, page.draft, known);
      const why = draft.type === 'extension' && draft.extensionId === null ? NOT_HERE : phrase('It led to a page, or had a button for an automation, that is not there');
      if (JSON.stringify(draft) !== JSON.stringify(page.draft)) left.add({ where: page.where, what: 'page', how: 'changed', why, original: page.there.draft });
      const problem = refusal(() => { updatePage(request, interfaceId, page.id, { draft }); });
      if (problem !== null) left.add({ where: page.where, what: 'page', how: 'changed', why: phrase('It does not lead to other pages any more. {problem}', { problem: asValue(problem) }), original: page.there.draft });
      page.draft = draft;
      pages.push(page);
    }
  }
  return { interfaces: count, pages, known };
}

/** Readers see again what they saw, if it would pass the check of a request now. */
export async function publishPages(making: Making, { pages, known }: ArrivedPages): Promise<void> {
  const { renewal, left, progress } = making;
  const [request, breaks] = [requestOf(making), new Breaks()];
  for (const { id, interfaceId, where, there, draft } of pages) {
    if (there.published === null) continue;
    progress.check();
    await breaks.maybe();
    const say = (why: Said): void => { left.add({ where, what: 'page', how: 'changed', why: phrase('It has to be published again. {why}', { why: asValue(why) }) }); };
    const parsed = pageConfigSchema.safeParse(renewal.inside(there.published));
    if (!parsed.success) { say(phrase('What was published cannot be read')); continue; }
    const published = onlyKnown(making, parsed.data, known);
    const isOther = JSON.stringify(published) !== JSON.stringify(draft);
    const problem = refusal(() => {
      if (isOther) updatePage(request, interfaceId, id, { draft: published });
      const { revision } = storedPage(making.store.db, interfaceId, id);
      try { publishPage(request, { interfaceId, pageId: id }, { ifRevision: String(revision), open: [] }); } finally { if (isOther) updatePage(request, interfaceId, id, { draft }); }
    });
    if (problem !== null) say(problem);
  }
}

export function refusal(work: () => void): Said | null {
  try { work(); return null; } catch (error) { if (error instanceof AppError) return error.said; throw error; }
}

/** Without what leads to a page, an automation or an extension that is not there. */
function onlyKnown(making: Making, page: PageConfig, known: ReadonlySet<string>): PageConfig {
  const source = (one: PageSource): PageSource => ({ ...one, detailPageId: one.detailPageId && known.has(one.detailPageId) ? one.detailPageId : null });
  const item = (one: DashboardItem): DashboardItem => (one.kind === 'button' ? { ...one, pageId: one.pageId && known.has(one.pageId) ? one.pageId : null } : one.kind === 'text' ? one : { ...one, source: source(one.source) });
  switch (page.type) {
    case 'list': case 'record': return { ...page, source: source(page.source), buttons: buttonsOf(page).filter(({ automationId, pageId }) => { const to = automationId ?? pageId; return to === undefined || known.has(to); }) };
    case 'dashboard': return { ...page, items: page.items.map(item) };
    case 'overview': return { ...page, pageIds: page.pageIds.filter((id) => known.has(id)) };
    case 'form': return page;
    case 'extension': return { ...withKnownExtension(making, page), sources: page.sources.map((one) => ({ ...one, source: source(one.source) })) };
  }
}
