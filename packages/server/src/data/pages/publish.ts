import { AppError, phrase } from '@toastable/shared';
import type { BodyOf, Id, PublishPlan } from '@toastable/shared';
import { inTransaction } from '../../db/open.ts';
import type { Database } from '../../db/open.ts';
import { asValue } from '../../language/said.ts';
import { closeLinks } from '../forms/index.ts';
import { prepared } from '../memory/statements.ts';
import { forgetApprovals, keepingApprovals, publishingMeans } from '../viewLinks/approvals.ts';
import { lookThrough, schemaOf } from './building.ts';
import type { PageRequest } from './building.ts';
import { needReadable, needSameRevision } from './pages.ts';
import { problemsOf } from './problems.ts';
import { needPublishRights } from './rights.ts';
import { readConfig, storedPage } from './stored.ts';

interface Place { interfaceId: Id<'interface'>; pageId: Id<'page'> }

/** Exactly the draft that the person has seen, and only if they have themselves what it hands out. `open`: tables that people from outside may see whole, see `Opening`. */
export function publishPage(building: PageRequest, place: Place, asked: BodyOf<'publishPage'>): void { inTransaction(building.store.db, () => { publishWithin(building, place, asked); }); }
/** Inside a transaction of whoever calls. */
export function publishWithin(building: PageRequest, place: Place, { ifRevision, open }: BodyOf<'publishPage'>): void {
  const { store: { opening }, baseId, gate } = building;
  opening.watch(baseId, { actor: gate.actor, open }, () => { publish(building, place, ifRevision); }, place);
}
/** Carries the answer out of the transaction, which is then undone. */
class Planned extends Error {
  readonly plan: PublishPlan;
  constructor(plan: PublishPlan) { super('Planned'); this.plan = plan; } // no text
}
/** Who would see what, by really doing it and taking it back. */
export function planPublishing(building: PageRequest, place: Place, { ifRevision }: BodyOf<'planPublishing'>): PublishPlan {
  const { store: { db, opening }, baseId, gate } = building;
  try {
    return inTransaction(db, () => {
      const links = publishingMeans(building.store, schemaOf(building), place.pageId, storedPage(db, place.interfaceId, place.pageId).draft, gate.userId);
      const plan = opening.plan(baseId, gate.actor, () => { publish(building, place, ifRevision); }, place);
      throw new Planned({ ...plan, links });
    });
  } catch (error) {
    if (error instanceof Planned) return error.plan;
    throw error;
  }
}
function publish(building: PageRequest, { interfaceId, pageId: id }: Place, ifRevision: string): void {
  const { store, gate } = building;
  const { db } = store;
  const stored = storedPage(db, interfaceId, id);
  needSameRevision(stored, ifRevision);
  const page = needReadable(stored.draft);
  needPublishRights(building, page);
  const schema = schemaOf(building);
  const [problem] = problemsOf(page, { db, schema, interfaceId, look: lookThrough(gate, schema), opens: (tableId) => gate.table(tableId).permissions.has('record.read') });
  if (problem) throw new AppError('invalidValue', phrase('This page cannot be published yet. {problem}', { problem: asValue(problem.message) }), { path: ['draft', ...problem.path] });
  const before = readConfig(stored.published);
  // Its links were closed as long as no such form was published.
  if (page.type === 'form' && !(before?.type === 'form' && before.tableId === page.tableId)) closeUnlessMay(building, id, page.tableId);
  keepingApprovals(store, building.baseId, gate.userId, () => {
    prepared(db, 'UPDATE pages SET published = draft, published_at = ?, published_by = ? WHERE id = ?').run(new Date(store.nowMs).toISOString(), gate.userId, id);
  });
}
/** Opening a form to strangers is a right of its own, also when an old link would do it. */
export function closeUnlessMay({ store: { db }, gate }: Pick<PageRequest, 'store' | 'gate'>, id: Id<'page'>, tableId: Id<'table'>): void {
  if (!gate.table(tableId).permissions.has('form.publishLink')) closeLinks(db, id);
}
export function unpublishPage({ store: { db } }: PageRequest, interfaceId: Id<'interface'>, id: Id<'page'>): void {
  storedPage(db, interfaceId, id);
  inTransaction(db, () => { hidePage(db, id); });
}
/** Its draft stays. */
export function hidePage(db: Database, id: Id<'page'>): void {
  prepared(db, 'UPDATE pages SET published = NULL, published_at = NULL, published_by = NULL WHERE id = ?').run(id);
  forgetApprovals(db, id);
}
