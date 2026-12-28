import type { Actor, Id, PublishPlan } from '@sharetable/shared';

/** What a request says about tables that would be open: who sends it, and which ones are meant to be. */
export interface Named { actor: Actor; open: readonly Id<'table'>[] }
/** Whom a rule limits that reads a field, by name if the person may know it. */
export interface Bound { who: string[]; others: number }

/** What is said about links comes from elsewhere: they have a check of their own. */
export type OpeningPlan = Omit<PublishPlan, 'links'>;
interface Publishing { interfaceId: Id<'interface'>; pageId: Id<'page'> }

/**
 * The one check that nobody opens a table unnoticed to people who have an interface and nothing else (decision 032). `access/opening.ts` has it; here is what
 * the data layer sees of it. Without it, as in a base that is still arriving, nothing is watched.
 */
export interface Opening {
  /**
   * Does the work inside a transaction and looks before and after it which tables are open to whom without any limit. If there are more than before and
   * `named` doesn't say exactly these, it throws, and the transaction undoes the work. `publishing`: this page answers for all of its tables, also for those
   * that were open before.
   */
  watch<T>(baseId: Id<'base'>, named: Named | null, work: () => T, publishing?: Publishing): T;
  /** The same look for whoever is about to publish, without refusing. Whoever calls undoes the work. */
  plan(baseId: Id<'base'>, actor: Actor, work: () => void, publishing: Publishing): OpeningPlan;
  /** Those of these people whom one of the rules limits on a published page. */
  boundBy(baseId: Id<'base'>, ruleIds: ReadonlySet<Id<'rule'>>, actor: Actor): Bound;
}
export const UNWATCHED: Opening = { watch: (_baseId, _named, work) => work(), plan: () => ({ clients: [], count: 0, open: [] }), boundBy: () => ({ who: [], others: 0 }) };
