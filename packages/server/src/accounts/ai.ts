import { AI_USE_DAYS, AppError, DEFAULT_AI_SETTINGS, aiSettingsSchema } from '@sharetable/shared';
import type { AiConnection, AiGroup, AiSettings, AiUse, BodyOf, Id } from '@sharetable/shared';
import { revisionOf } from '../data/revision.ts';
import { recorded } from './audit.ts';
import { DAY, callerId, missing, timeAt } from './context.ts';
import type { Accounts, Caller } from './context.ts';
import { requirePermission } from './permissions.ts';
import { shownBases, shownTables } from './tokenReach.ts';

type Store = Pick<Accounts, 'data'>;
/** Kept beside the settings of the installation. A stored value that is not valid any more counts as not set, so that the door is rather closed than open. */
const KEYS = { isOn: 'ai.isOn', groups: 'ai.groups', instructions: 'ai.instructions' } as const;
const NAMES = Object.keys(KEYS) as (keyof AiSettings)[];

/** For the server itself, without a check. */
export function currentAiSettings({ data }: Store): AiSettings {
  const stored = data.installation.settings();
  const valid = NAMES.flatMap((name) => {
    const parsed = aiSettingsSchema.shape[name].safeParse(stored.get(KEYS[name]));
    return parsed.success ? [[name, parsed.data]] : [];
  });
  return { ...DEFAULT_AI_SETTINGS, ...Object.fromEntries(valid) } as AiSettings;
}

export function readAiSettings(context: Accounts, caller: Caller): AiSettings {
  requirePermission(context, caller, 'settings.manage');
  return currentAiSettings(context);
}

/** All or nothing. The audit log gets the old and the new value of everything that changed. */
export function updateAiSettings(context: Accounts, caller: Caller, { groups, ifRevision, ...rest }: BodyOf<'updateAiSettings'>): AiSettings {
  return recorded(context, { userId: callerId(caller), action: 'updateAiSettings', address: caller.address }, (note) => {
    requirePermission(context, caller, 'settings.manage');
    const old = currentAiSettings(context);
    requireSeen(old.instructions, ifRevision);
    const next = aiSettingsSchema.parse({ ...old, ...given(rest), groups: { ...old.groups, ...given(groups ?? {}) } });
    for (const name of NAMES) if (JSON.stringify(next[name]) !== JSON.stringify(old[name])) context.data.installation.setSetting(KEYS[name], next[name]);
    const flat = ({ isOn, instructions, groups: each }: AiSettings): Record<string, unknown> => ({ isOn, instructions, ...each });
    const [before, after] = [flat(old), flat(next)];
    note({ changes: Object.keys(after).filter((name) => before[name] !== after[name]).map((name) => ({ setting: name, from: before[name], to: after[name] })) });
    return next;
  });
}
/** Of the instructions only: two people who move different switches both keep their change. */
export const revisionOfInstructions = (text: string): string => revisionOf(text);
function requireSeen(text: string, ifRevision: string | undefined): void {
  if (ifRevision !== undefined && ifRevision !== revisionOfInstructions(text)) throw new AppError('conflict', 'Somebody else changed these instructions in the meantime.', { path: ['ifRevision'] });
}
const given = (changes: object): object => Object.fromEntries(Object.entries(changes).filter(([, value]) => value !== undefined));

/** The first moment that still counts. */
const since = (context: Pick<Accounts, 'clock'>): string => timeAt(context.clock(), -AI_USE_DAYS * DAY).slice(0, 10);
export function listAiConnections(context: Accounts, caller: Caller): AiConnection[] {
  requirePermission(context, caller, 'settings.manage');
  return context.data.ai.connections(since(context)).map((one): AiConnection => {
    const token = context.data.tokens.byId(one.tokenId);
    if (!token) return { ...one, reach: null };
    const { baseIds, tables, canWrite, canWriteScripts } = token;
    return { ...one, reach: { bases: shownBases(context, caller.actor, baseIds), tables: shownTables(context, caller.actor, tables), canWrite, canWriteScripts } };
  });
}
export const aiUseOf = (context: Accounts, userId: Id<'user'>): Map<Id<'token'>, AiUse> => context.data.ai.useOf(userId, since(context));
export const forgetOldAiUse = (context: Accounts): void => { context.data.ai.removeOld(since(context)); };

/** `calls`: how many tools were called. `program`: how it calls itself, if it said so this time. */
export function noteAiUse(context: Accounts, { tokenId, userId }: { tokenId: Id<'token'>; userId: Id<'user'> }, { calls, program }: { calls: number; program?: string | null }): void {
  const tokenName = context.data.tokens.nameOf(tokenId);
  if (tokenName !== null) context.data.transaction(() => { context.data.ai.used({ tokenId, tokenName, userId, program, at: timeAt(context.clock()), calls }); });
}

export const readBaseInstructions = (context: Store, baseId: Id<'base'>): string => context.data.ai.instructionsOf(baseId);
export function setBaseInstructions(context: Accounts, caller: Caller, baseId: Id<'base'>, { text, ifRevision }: BodyOf<'setBaseInstructions'>): void {
  recorded(context, { userId: callerId(caller), action: 'setBaseInstructions', targetId: baseId, address: caller.address }, () => {
    const { actor } = caller;
    const may = (permission: 'record.read' | 'access.manage'): boolean => context.access.can(actor, permission, { level: 'base', id: baseId }).allowed;
    if (actor.kind !== 'user' || actor.viewingAs || !may('access.manage')) throw may('record.read') ? new AppError('notAllowed', 'You are not allowed to do this.') : missing();
    const from = context.data.ai.instructionsOf(baseId);
    requireSeen(from, ifRevision);
    // Without the text: whoever reads the log may not open the base.
    context.data.ai.setInstructions(baseId, text);
  });
}
