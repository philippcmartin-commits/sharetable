import type { NetworkAnswer } from '@sharetable/shared';
import type { HandlerInput, Handlers } from '../http/server.ts';
import { requireNetworkRight, setNetwork } from '../network/settings.ts';
import type { NetworkContext } from '../network/settings.ts';
import { watchedAccounts } from './watched.ts';

/** `network.changed` opens or closes the door after a moment, so that the answer still gets out through the old one. */
interface Context extends NetworkContext { network: { answer(): NetworkAnswer; names(): readonly string[]; changed(): void } }

export function networkHandlers({ store, accounts, network }: Context): Pick<Handlers, 'readNetwork' | 'setNetwork'> {
  const caller = ({ actor, address }: Pick<HandlerInput, 'actor' | 'address'>) => ({ actor, address });
  return {
    readNetwork(input) { requireNetworkRight({ store, accounts }, caller(input)); return network.answer(); },
    setNetwork(input) {
      setNetwork({ store, accounts: watchedAccounts(accounts, input) }, caller(input), input.body, network.names());
      network.changed();
      return network.answer();
    },
  };
}
