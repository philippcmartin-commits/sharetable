import type { Accounts } from '../accounts/index.ts';
import type { Backups } from '../backup/service.ts';
import type { HandlerInput, Handlers } from '../http/server.ts';
import { watchedAccounts } from './watched.ts';

type Name = 'readBackups' | 'listFolders' | 'makeFolder' | 'updateBackups' | 'takeBackup' | 'endRestorePause';

/** Rights are checked by the pipeline and again in `src/backup`, inside the transaction. */
export function backupHandlers({ backups, accounts }: { backups: Backups; accounts: Accounts }): Pick<Handlers, Name> {
  const caller = ({ actor, address }: Pick<HandlerInput, 'actor' | 'address'>) => ({ actor, address });
  return {
    readBackups: (input) => backups.read(caller(input)),
    updateBackups: (input) => backups.update(() => watchedAccounts(accounts, input), caller(input), input.body),
    listFolders: (input) => backups.folders(caller(input), input.body.path),
    makeFolder: (input) => backups.newFolder(() => watchedAccounts(accounts, input), caller(input), input.body),
    takeBackup: (input) => backups.take(() => watchedAccounts(accounts, input), caller(input)),
    endRestorePause: (input) => backups.endRestorePause(() => watchedAccounts(accounts, input), caller(input)),
  };
}
