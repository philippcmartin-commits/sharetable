import type { AiRouteName, AiSettings, AiSettingsAnswer } from '@sharetable/shared';
import * as accounts from '../accounts/index.ts';
import type { Accounts } from '../accounts/index.ts';
import type { Handlers } from '../http/server.ts';
import { TOOLS } from '../mcp/tools/index.ts';
import { pathId } from './content.ts';
import { watchedAccounts } from './watched.ts';

const tools: AiSettingsAnswer['tools'] = TOOLS.map(({ name, group }) => ({ name, group }));
const answer = (settings: AiSettings): AiSettingsAnswer => ({ ...settings, revision: accounts.revisionOfInstructions(settings.instructions), tools });

/** What an admin and the Owner of a base decide about programs with an AI. */
export const aiHandlers = (context: Accounts): Pick<Handlers, AiRouteName> => ({
  readAiSettings: (input) => answer(accounts.readAiSettings(context, input)),
  updateAiSettings: (input) => answer(accounts.updateAiSettings(watchedAccounts(context, input), input, input.body)),
  listAiConnections: (input) => ({ connections: accounts.listAiConnections(context, input) }),
  readBaseInstructions(input) {
    const text = accounts.readBaseInstructions(context, pathId(input, 'baseId'));
    return { text, revision: accounts.revisionOfInstructions(text) };
  },
  setBaseInstructions(input) { accounts.setBaseInstructions(watchedAccounts(context, input), input, pathId(input, 'baseId'), input.body); },
});
