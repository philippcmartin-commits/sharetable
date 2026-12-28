import type { Actor, Door, Id, Route, RouteName } from '@sharetable/shared';
import type { Companion, Ports } from './ports.ts';
import { aiNow } from './throughAi.ts';

/** Who the entry is about, as far as known by now. */
interface AuditWho { userId: Id<'user'> | null; targetId: string | null; door: Door; actor: Actor | null }
/** These changes stand in the history of the record. By an AI they get an entry only for what they changed beside it, which the handler notes. */
const IN_HISTORY: ReadonlySet<RouteName> = new Set<RouteName>(['createRecords', 'updateRecords', 'upsertRecords', 'createComment']);

/**
 * The entry in the audit log for one request to a route with `audit`, and for every change by an AI that no history shows. A change and its entry are saved in one transaction: the entry rides
 * along in the first one that the handler commits (`ports.together`). Work that changes nothing gets its entry afterwards.
 */
export class RequestAudit {
  /** undefined: it gets no entry. */ readonly #action: string | undefined;
  readonly #ports: Pick<Ports, 'audit' | 'together'>;
  readonly #address: string;
  readonly #who: () => AuditWho;
  #details: Record<string, unknown> = {};
  #targetId: string | null = null;
  /** `itself`: the work writes its own entry. `later`: it is written when work that goes on after the answer is over. */ #by: 'route' | 'itself' | 'later' = 'route';
  #written = false;
  readonly #onlyNoted: boolean;

  constructor(route: Route & { name: RouteName }, ports: Pick<Ports, 'audit' | 'together'>, address: string, who: () => AuditWho) {
    const changes = route.method !== 'GET' && route.tokens === 'write';
    this.#onlyNoted = route.audit === undefined && IN_HISTORY.has(route.name);
    this.#action = route.audit ?? (aiNow() && changes ? route.name : undefined);
    this.#ports = ports; this.#address = address; this.#who = who;
  }
  note(details: Record<string, unknown>, targetId?: string): void {
    Object.assign(this.#details, details);
    if (targetId !== undefined) this.#targetId = targetId;
  }
  byItself(): void { this.#by = 'itself'; }
  written(): void { this.#written = true; }
  later(): (details: Record<string, unknown>) => void {
    this.#by = 'later';
    return (details) => { this.#write(details['failed'] ? 'failed' : 'done', details); };
  }

  run<T>(work: () => T): T {
    if (this.#action === undefined) return work();
    let saved = false;
    const companion: Companion = {
      save: () => { saved = this.#by === 'route' && !this.#written && !(this.#onlyNoted && Object.keys(this.#details).length === 0); if (saved) this.#write('done'); },
      committed: () => { if (saved) this.#written = true; },
    };
    return this.#ports.together(companion, work);
  }
  done(): void { if (this.#by !== 'later') this.#end('done'); }
  failed(reason: string): void { this.#end('failed', { reason }); }

  #end(result: 'done' | 'failed', details?: Record<string, unknown>): void {
    if (this.#action === undefined || this.#written || this.#onlyNoted) return;
    this.#written = true;
    this.#write(result, details);
  }
  #write(result: 'done' | 'failed', details: Record<string, unknown> = {}): void {
    const { userId, targetId, door, actor } = this.#who();
    const through = { ...(door.via === 'page' ? { pageId: door.pageId } : {}), ...(actor?.kind === 'token' && actor.ai ? { throughAi: true, apiToken: actor.tokenId, apiTokenName: actor.ai.tokenName } : {}) };
    this.#ports.audit({ action: this.#action ?? '', userId, targetId: this.#targetId ?? targetId, address: this.#address, details: { ...this.#details, ...details, ...through, result } });
  }
}
