import { forgetOldAiUse } from './ai.ts';
import { DAY, HOUR, MINUTE, timeAt } from './context.ts';
import type { Accounts } from './context.ts';
import { DEVICE_KNOWN_FOR } from './signIn.ts';
import { currentSettings } from './settings.ts';

/** Deletes what has expired. Only for space: everything checks its own times when it is used. Call it about once an hour. */
export function cleanUp(context: Accounts): void {
  const now = context.clock();
  const { sessionIdleMinutes, sessionMaxHours } = currentSettings(context);
  context.data.transaction(() => {
    context.data.sessions.removeOld(timeAt(now), timeAt(now, -sessionMaxHours * HOUR), timeAt(now, -sessionIdleMinutes * MINUTE));
    context.data.links.removeOld(timeAt(now));
    context.data.sso.starts.removeOld(timeAt(now));
    context.data.devices.removeOld(timeAt(now, -DEVICE_KNOWN_FOR));
    context.data.limits.removeOld(timeAt(now, -DAY), timeAt(now));
    forgetOldAiUse(context);
  });
}
