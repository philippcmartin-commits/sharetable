import type { AccessService, Actor, Id } from '@sharetable/shared';
import { moment } from '../data/query/moment.ts';
import type { Connection } from './connection.ts';

export interface ToldRun { automationId: Id<'automation'>; runId: Id<'run'> }
/** Above that many the screen fetches its list again. */
const MOST_RUNS = 50;

/** What one screen still has to be told about the automations of the base it shows. */
export class AutomationNews {
  readonly baseId: Id<'base'>;
  /** Definitions, states or order. */ list = false;
  readonly #runs = new Map<Id<'run'>, ToldRun>();
  #isTooMany = false;
  constructor(baseId: Id<'base'>) { this.baseId = baseId; }

  /** An empty list: more than anybody wants to hear one by one. */
  add(runs: readonly ToldRun[]): void {
    for (const run of runs) this.#runs.set(run.runId, run);
    this.#isTooMany ||= runs.length === 0 || this.#runs.size > MOST_RUNS;
    if (this.#isTooMany) this.#runs.clear();
  }
  get runs(): ToldRun[] | null { return this.#isTooMany ? [] : this.#runs.size > 0 ? [...this.#runs.values()] : null; }
}

/** Notes something for every screen that shows this base. true: there is one. */
export function note(connections: Iterable<Connection>, baseId: Id<'base'>, change: (news: AutomationNews) => void): boolean {
  let hasOne = false;
  for (const connection of connections) {
    if (connection.watch?.baseId !== baseId) continue;
    if (connection.automations?.baseId !== baseId) connection.automations = new AutomationNews(baseId);
    change(connection.automations);
    hasOne = true;
  }
  return hasOne;
}

/** Only for people who may see automations at this moment. Nobody else learns that there are any. */
export function tellAutomations(connection: Connection, actor: Actor, access: Pick<AccessService, 'can'>): void {
  const { automations: news, watch } = connection;
  connection.automations = null;
  // The screen has gone on to another base.
  if (!news || watch?.baseId !== news.baseId) return;
  const { baseId, list, runs } = news;
  if (!access.can(actor, 'automation.edit', { level: 'base', id: baseId }).allowed) return;
  if (list) connection.send({ type: 'automationsChanged', baseId, readAt: moment() });
  if (runs) connection.send({ type: 'runChanged', baseId, runs, readAt: moment() });
}
