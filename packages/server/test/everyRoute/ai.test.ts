import type { AiRouteName } from '@sharetable/shared';
import { everyRoute, inBase, installation } from './matrix.ts';
import type { Case } from './matrix.ts';

/** The door itself, `/mcp`, is no route of the list. Its tests are in `test/mcp`. */
const cases: Record<AiRouteName, Case> = {
  readAiSettings: { expected: installation('settings'), request: () => ['/ai/settings'] },
  updateAiSettings: { expected: installation('settings'), request: () => ['/ai/settings', { isOn: true, groups: { publishing: true }, instructions: 'Be brief.' }] },
  listAiConnections: { expected: installation('settings'), request: () => ['/ai/connections'] },
  readBaseInstructions: { expected: inBase('viewer', { tokens: 'read', reads: true }), request: (t) => [`/bases/${t.base}/ai-instructions`] },
  // An AI follows them with the rights of whoever connected it, so it takes the highest right there is in a base, and no token.
  setBaseInstructions: { expected: inBase('owner'), request: (t) => [`/bases/${t.base}/ai-instructions`, { text: 'Films are always in capitals.' }] },
};
everyRoute(cases);
