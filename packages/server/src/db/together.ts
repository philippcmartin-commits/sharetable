import { AsyncLocalStorage } from 'node:async_hooks';

/** Something that belongs to a change made elsewhere and has to be saved with it, such as its entry in the audit log. */
interface Companion {
  /** Called last inside each transaction. If it throws, the whole transaction is undone. */ save(): void;
  /** Called after the COMMIT. */ committed(): void;
}
const companions = new AsyncLocalStorage<Companion | undefined>();

/**
 * Every transaction that `work` opens, however deep and also after waiting, takes `companion` along. So nobody on the way has to pass it on,
 * and nobody can forget it. A change outside a transaction doesn't take it along: write with `inTransaction`.
 */
export const savedTogether = <T>(companion: Companion, work: () => T): T => companions.run(companion, work);
/** For work that a request only sets off. Its transactions are not those of the request, so they take no companion along. */
export const savedAlone = <T>(work: () => T): T => companions.run(undefined, work);
export const companionNow = (): Companion | undefined => companions.getStore();
