import { AppError, phrase, MOST_SECRETS, newId } from '@sharetable/shared';
import type { BodyOf, Id, PeopleAnswer, SecretSharing } from '@sharetable/shared';
import { decrypt, encrypt } from '../accounts/encryption.ts';
import { allowedAddresses } from '../data/automations/allowedAddresses.ts';
import { needSameRevision } from '../data/automations/definitions.ts';
import { inBase } from '../data/automations/inBase.ts';
import { changedScripts, scriptsIn } from '../data/automations/scripts.ts';
import { rightsTo, usersOfSecrets } from '../data/automations/secretList.ts';
import type { SecretViewer } from '../data/automations/secretList.ts';
import { chosenFor, isNarrower, isPart, sharedSecrets } from '../data/automations/secretSharing.ts';
import { allowOne, stopUses, useOf } from '../data/automations/secretUses.ts';
import type { RunningStep } from '../data/automations/secretUses.ts';
import { addSecret, deleteSecret, encryptedSecret, isNameTaken, setSecret, setSharing, storedSecrets } from '../data/automations/secrets.ts';
import type { StoredSecret } from '../data/automations/secrets.ts';
import { storedAutomation } from '../data/automations/stored.ts';
import type { RecordStore } from '../data/records/store.ts';

export interface SecretsContext { store: RecordStore; encryptionKey: Buffer }
/** A person at the secrets of one base. */
interface At extends SecretsContext { baseId: BaseId; viewer: SecretViewer; /** Whom they can choose. */ people(): PeopleAnswer }
type BaseId = Id<'base'>;
type SecretId = Id<'secret'>;
type AutomationId = Id<'automation'>;

/** A value copied to another secret or another base does not open there. */
const purposeOf = (baseId: BaseId, id: SecretId): string => `secret:${baseId}:${id}`;
const unknown = (): AppError => new AppError('notFound', 'This secret does not exist');
const timeOf = ({ store }: SecretsContext): string => new Date(store.nowMs).toISOString();

/** The secret, if this person may change something about it. One that they don't even see is as unknown as one that isn't there. */
function changeable({ store: { db }, baseId, viewer }: At, id: SecretId): { secret: StoredSecret; may: 'all' | 'narrow' } {
  const secret = storedSecrets(db, baseId).find((one) => one.id === id);
  const rights = secret && rightsTo(viewer, secret, sharedSecrets(db, baseId, viewer.userId).has(secret.name));
  if (!secret || !rights) throw unknown();
  if (!rights.mayChange) throw new AppError('notAllowed', 'Only whoever made this secret, or manages the access to this base, can do this');
  return { secret, may: rights.mayChange };
}
/** Whoever is chosen already may stay, also if they don't work in the base any more. */
function needKnown({ people }: At, sharing: SecretSharing, before: PeopleAnswer): void {
  if (sharing.with !== 'chosen') return;
  const known = people();
  if (isPart(sharing.userIds, [...known.users, ...before.users]) && isPart(sharing.groupIds, [...known.groups, ...before.groups])) return;
  throw new AppError('invalidValue', 'You can only choose people and groups that you find in this base', { path: ['sharing'] });
}

/** `made` is told the ID inside the transaction, for the audit log. */
export function createSecret(at: At, { name, value, sharing }: BodyOf<'createSecret'>, made: (id: SecretId) => void): SecretId {
  const { store: { db }, encryptionKey, baseId, viewer: { userId: by } } = at;
  const id = newId('secret');
  addSecret(db, { id, baseId, name, valueEncrypted: encrypt(encryptionKey, purposeOf(baseId, id), value), sharing, by, at: timeOf(at) }, () => {
    if (isNameTaken(db, baseId, name)) throw new AppError('conflict', 'There is already a secret with this name', { path: ['name'] });
    if (storedSecrets(db, baseId).length >= MOST_SECRETS) throw new AppError('conflict', phrase('A base has at most {number} secrets. Delete one that nobody uses', { number: MOST_SECRETS }));
    needKnown(at, sharing, { users: [], groups: [] });
    made(id);
  });
  return id;
}
/** Scripts take the new value from their next start on. */
export function replaceSecret(at: At, id: SecretId, value: string): void {
  const { store: { db }, encryptionKey, baseId, viewer: { userId: by } } = at;
  setSecret(db, { id, baseId, valueEncrypted: encrypt(encryptionKey, purposeOf(baseId, id), value), by, at: timeOf(at) }, () => { changeable(at, id); });
}
/** For good. A step that names it says what is missing, and fails if it runs. */
export function removeSecret(at: At, id: SecretId): void { deleteSecret(at.store.db, at.baseId, id, () => { changeable(at, id); }); }

/** Scripts that were allowed to use it go on. Whoever manages the access without having made it can only take people away. */
export function shareSecret(at: At, id: SecretId, sharing: SecretSharing, note: () => void): void {
  const { db } = at.store;
  setSharing(db, id, sharing, () => {
    const { secret, may } = changeable(at, id);
    const before = chosenFor(db, id);
    if (may === 'narrow' && !isNarrower({ with: secret.sharedWith, chosen: before }, sharing)) throw new AppError('notAllowed', 'Only whoever made this secret can share it with more people');
    needKnown(at, sharing, before);
    note();
  });
}
/** The person has seen the drafts, so they stand for them. What runs is only allowed as far as it is the same. */
export function allowSecret(at: At, id: SecretId, automations: BodyOf<'allowSecret'>['automations']): void {
  const { store, baseId, viewer } = at;
  const { db } = store;
  inBase(store, baseId, () => {
    const secret = storedSecrets(db, baseId).find((one) => one.id === id);
    if (!secret || !viewer.writesScripts || !sharedSecrets(db, baseId, viewer.userId).has(secret.name)) throw unknown();
    for (const { id: automationId, revision } of automations) {
      const stored = storedAutomation(db, baseId, automationId);
      needSameRevision(stored, revision);
      const { draft, live } = stored;
      const others = live ? changedScripts(draft, live.definition) : [];
      const liveScripts = live ? scriptsIn(live.definition).filter((script) => !others.includes(script)) : [];
      allowOne(db, automationId, secret, { draft, version: live?.version ?? null, liveScripts }, { by: viewer.userId, at: timeOf(at) });
    }
  });
}
/** Really ends it, for the draft, for what runs and for tests that wait. A script that is running at this moment has the value already. Returns where. */
export function stopSecret(at: At, id: SecretId, automationId: AutomationId | null, note: (stopped: AutomationId[]) => void): void {
  const { store, baseId, viewer } = at;
  const { db } = store;
  inBase(store, baseId, () => {
    const { secret } = changeable(at, id);
    if (automationId !== null) storedAutomation(db, baseId, automationId);
    const stopped = automationId !== null ? [automationId]
      : usersOfSecrets(db, baseId, viewer, true).flatMap((usesOf) => { const use = usesOf(secret.name); return use && use.allowed !== 'none' && !use.isStillShared ? [use.id] : []; });
    for (const one of stopped) stopUses(db, one, id);
    note(stopped);
  });
}

/** What the engine needs to know before a script starts. */
interface ScriptAccess {
  /** Throws an `AppError` that says which name does not exist, or that this script may not use. */ readSecrets(baseId: BaseId, names: readonly string[], step: RunningStep): Record<string, string>;
  /** Special addresses that `fetch` may reach all the same. IPv6 without brackets. */ allowedHosts(baseId: BaseId): { host: string; port: number }[];
}
interface AccessContext extends SecretsContext { /** Has `script.edit` in this base right now. */ isAuthor(userId: Id<'user'>, baseId: BaseId): boolean }
export const scriptAccess = (context: AccessContext): ScriptAccess =>
  ({ readSecrets: (baseId, names, step) => readSecrets(context, baseId, names, step), allowedHosts: (baseId) => allowedAddresses(context.store.db, baseId) });

/** The values, for one script that is about to start. Never put them into anything that is saved, logged or answered. */
function readSecrets({ store: { db, memory }, encryptionKey, isAuthor }: AccessContext, baseId: BaseId, names: readonly string[], step: RunningStep): Record<string, string> {
  // Nothing opens the secrets of a base in the trash.
  if (names.length > 0 && !memory.schema(baseId)) throw new AppError('notFound', 'This base does not exist');
  return Object.fromEntries(names.map((name) => {
    const stored = encryptedSecret(db, baseId, name);
    if (!stored) throw new AppError('invalidValue', phrase('There is no secret “{name}” in this base any more', { name }), { path: ['secretNames', name] });
    const use = useOf(db, step, stored.id);
    if (!use) throw new AppError('notAllowed', phrase('This script may not use the secret “{name}”. Somebody who may use it has to allow it', { name }), { path: ['secretNames', name] });
    if (use.isTest && (use.tester === null || !isAuthor(use.tester, baseId) || !sharedSecrets(db, baseId, use.tester).has(name))) {
      throw new AppError('notAllowed', phrase('The secret “{name}” is not shared any more with the person who tests this', { name }), { path: ['secretNames', name] });
    }
    try { return [name, decrypt(encryptionKey, purposeOf(baseId, stored.id), stored.valueEncrypted)]; } catch {
      throw new AppError('conflict', phrase('The secret “{name}” can\'t be opened with the key of this server. Give it its value again', { name }), { path: ['secretNames', name] });
    }
  }));
}
