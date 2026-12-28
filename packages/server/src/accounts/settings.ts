import { AppError, DEFAULT_SETTINGS, settingsSchema } from '@sharetable/shared';
import type { Settings } from '@sharetable/shared';
import { recorded } from './audit.ts';
import { callerId } from './context.ts';
import type { Accounts, Caller } from './context.ts';
import { requirePermission } from './permissions.ts';

const NAMES = Object.keys(DEFAULT_SETTINGS) as (keyof Settings)[];

/** For the server itself, without a check. A stored value that is not valid any more counts as not set. */
export function currentSettings(context: Pick<Accounts, 'data'>): Settings {
  const stored = context.data.installation.settings();
  const valid = NAMES.flatMap((name) => {
    const parsed = stored.has(name) ? settingsSchema.shape[name].safeParse(stored.get(name)) : null;
    return parsed?.success ? [[name, parsed.data]] : [];
  });
  return { ...DEFAULT_SETTINGS, ...Object.fromEntries(valid) } as Settings;
}

export function readSettings(context: Accounts, caller: Caller): Settings {
  requirePermission(context, caller, 'settings.manage');
  return currentSettings(context);
}

/** All or nothing. The audit log gets the old and the new value of everything that changed. */
export function updateSettings(context: Accounts, caller: Caller, changes: unknown): Settings {
  return recorded(context, { userId: callerId(caller), action: 'updateSettings', address: caller.address }, (note) => {
    requirePermission(context, caller, 'settings.manage');
    const parsed = settingsSchema.partial().safeParse(changes);
    if (!parsed.success) throw new AppError('invalidValue', 'A setting has a value that is not possible.', { path: (parsed.error.issues[0]?.path ?? []).filter((part) => typeof part !== 'symbol') });
    const old = currentSettings(context);
    const changed = NAMES.filter((name) => parsed.data[name] !== undefined && parsed.data[name] !== old[name]);
    for (const name of changed) context.data.installation.setSetting(name, parsed.data[name]);
    // As a list, because names like "tokenRecordsPerHour" are no secrets but look like some.
    note({ changes: changed.map((name) => ({ setting: name, from: old[name], to: parsed.data[name] })) });
    return currentSettings(context);
  });
}
