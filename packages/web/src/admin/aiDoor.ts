import type { AiSettingsAnswer } from '@sharetable/shared';
import { call } from '../api/call.ts';
import { useLoad } from '../parts/useLoad.ts';
import { signedInAs } from '../state/session.ts';

/** For hints on other screens. null: this person may not know, or it isn't known yet. Then a screen says nothing about it. */
export function useAiSettings(): AiSettingsAnswer | null {
  const mayKnow = signedInAs()?.canManageSettings === true;
  return useLoad<AiSettingsAnswer | null>(`ai-door-${mayKnow}`, () => (mayKnow ? call('readAiSettings') : Promise.resolve(null))).data;
}
