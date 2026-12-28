import { aiSettingsChangesSchema, baseInstructionsSchema } from '../ai.ts';
import type { Route } from '../routeTypes.ts';

const settings = { kind: 'permission', permissions: ['settings.manage'], scope: 'installation' } as const;
const inBase = (permission: 'record.read' | 'access.manage') => ({ kind: 'permission', permissions: [permission], scope: 'baseId' }) as const;
const ofBase = '/api/v1/bases/:baseId/ai-instructions';

/** What an admin decides about programs with an AI. Their own door is `/mcp`, which is no route of this list (decision 019). */
export const aiRoutes = {
  readAiSettings: { method: 'GET', path: '/api/v1/ai/settings', summary: 'Whether programs with an AI may connect, what they may do, and their instructions', guard: settings },
  updateAiSettings: { method: 'PATCH', path: '/api/v1/ai/settings', summary: 'Change them; the audit log keeps old and new values', guard: settings, confirm: true, audit: 'updateAiSettings', body: aiSettingsChangesSchema },
  listAiConnections: { method: 'GET', path: '/api/v1/ai/connections', summary: 'Tokens that programs with an AI have used in the last 30 days', guard: settings },
  readBaseInstructions: { method: 'GET', path: ofBase, summary: 'What every AI is told about this base', guard: inBase('record.read'), tokens: 'read' },
  /** An AI follows them with the rights of its owner, who can have more rights than whoever writes them. So it takes the highest right in the base, and never a token. */
  setBaseInstructions: { method: 'PUT', path: ofBase, summary: 'Change that', guard: inBase('access.manage'), audit: 'setBaseInstructions', body: baseInstructionsSchema },
} satisfies Record<string, Route>;
