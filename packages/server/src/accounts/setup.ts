import { AppError, INSTALLATION_PERMISSIONS, newId } from '@toastable/shared';
import { recorded, writeAudit } from './audit.ts';
import { missing, timeAt } from './context.ts';
import type { Accounts } from './context.ts';
import { checkNewPassword } from './passwordRules.ts';
import { hashSecret, newSecret, sameText } from './secrets.ts';
import { openSession } from './sessions.ts';
import type { NewSession } from './sessions.ts';
import { normalEmail } from './signIn.ts';

const isOpen = (context: Accounts): boolean => !context.data.users.exist() && !context.data.installation.setup()?.usedAt;

/** Call it at every start and print the code on the server machine. null: there is an admin. The code of an earlier start stops working. */
export function prepareSetup(context: Accounts): string | null {
  return context.data.transaction(() => {
    if (!isOpen(context)) return null;
    const code = newSecret('setup');
    context.data.installation.setSetupCode(hashSecret(code));
    return code;
  });
}

export const setupState = (context: Accounts, canLook = false): { needed: boolean; canLook?: true } => (isOpen(context) ? { needed: true, ...(canLook ? { canLook } : {}) } : { needed: false });

interface Setup { code: string; email: string; name: string; password: string; address: string; device?: string | null }
/** Creates the first user, who may manage users and settings. Afterwards it answers like a route that does not exist. */
export async function setup(context: Accounts, input: Setup): Promise<NewSession> {
  // Checked before the password is hashed, so strangers can't keep the server busy. The transaction below checks again.
  try { requireCode(context, input.code); } catch (error) {
    if (isOpen(context)) writeAudit(context, { userId: null, action: 'setup', address: input.address, details: { result: 'failed', reason: 'code' } });
    throw error;
  }
  const email = normalEmail(input.email);
  checkNewPassword(input.password, [email, input.name]);
  const passwordHash = await context.passwords.hash(input.password);
  return recorded(context, { userId: null, action: 'setup', address: input.address }, (_note, about) => {
    const now = timeAt(context.clock());
    requireCode(context, input.code);
    if (!context.data.installation.useSetupCode(hashSecret(input.code), now)) throw missing();
    const id = newId('user');
    context.data.users.add({ id, email, name: input.name.trim(), passwordHash, createdAt: now });
    for (const permission of INSTALLATION_PERMISSIONS) context.data.holders.grantInstallation(id, permission, now);
    about(id, id);
    return openSession(context, id, { address: input.address, device: input.device ?? null });
  });
}
function requireCode(context: Accounts, code: string): void {
  const stored = context.data.installation.setup();
  if (!isOpen(context) || !stored) throw missing();
  if (!sameText(hashSecret(code), stored.codeHash)) throw new AppError('invalidValue', 'The code is not right. It is shown where the server was started.', { path: ['code'] });
}
