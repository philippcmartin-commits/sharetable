import type { Accounts } from '../accounts/index.ts';
import type { HandlerInput } from '../http/server.ts';

/** Most functions in accounts and mail write their audit entry in the transaction of the change. The HTTP layer must hear of it, or there would be two. */
export function watchedAccounts(context: Accounts, input: Pick<HandlerInput, 'auditItself' | 'auditWritten'>): Accounts {
  input.auditItself();
  const { audit } = context.data;
  return { ...context, data: { ...context.data, audit: { ...audit, add(entry) { audit.add(entry); input.auditWritten(); } } } };
}
