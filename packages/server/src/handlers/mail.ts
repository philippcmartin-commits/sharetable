import { AppError } from '@sharetable/shared';
import type { HandlerInput, Handlers } from '../http/server.ts';
import type { Post } from '../mail/post.ts';
import { readMailLog, readMailServer, removeMailServer, setMailServer } from '../mail/server.ts';
import type { MailContext } from '../mail/server.ts';
import { watchedAccounts } from './watched.ts';

type Name = 'readMailServer' | 'setMailServer' | 'removeMailServer' | 'sendTestMail' | 'listMailLog';

/** Rights are checked by the pipeline and again in `src/mail`, inside the transaction. */
export function mailHandlers({ store, accounts, post }: MailContext & { post: Pick<Post, 'test'> }): Pick<Handlers, Name> {
  const caller = ({ actor, address }: Pick<HandlerInput, 'actor' | 'address'>) => ({ actor, address });
  return {
    readMailServer: (input) => readMailServer({ store, accounts }, caller(input)),
    setMailServer: (input) => setMailServer({ store, accounts: watchedAccounts(accounts, input) }, caller(input), input.body),
    removeMailServer(input) { removeMailServer({ store, accounts: watchedAccounts(accounts, input) }, caller(input)); },
    sendTestMail(input) {
      const { actor, address } = input;
      if (actor.kind !== 'user') throw new AppError('notAllowed', 'Only people can do this');
      return post.test({ actor, address });
    },
    listMailLog: (input) => readMailLog({ store, accounts }, caller(input), input.query.before),
  };
}
