import { SCOPED_PERMISSIONS, t, TOKEN_RIGHT_PERMISSIONS, tokenWrites } from '@toastable/shared';
import type { Actor, Id, PageConfig, Permission, Reason, ScopedPermission, TokenRight, ViewingAs, ViewingPlan } from '@toastable/shared';
import type { Place, RecordRule, RoleRef } from '../data/access/rows.ts';
import { personIn } from './reader.ts';
import type { Reader } from './reader.ts';
import { rightsOnPath } from './role.ts';
import type { Person } from './role.ts';

/** What an actor comes down to: whose grants count, and what cuts them. */
export interface Who {
  /** Whose grants, rules and "current user" count. null: nobody. */ person: Person | null;
  /** Set for automations and the system: these permissions, without any grant or rule. */ fixed: ReadonlySet<ScopedPermission> | null;
  /** Set: nothing is allowed at all, and this is why. */ nothing: Reason | null;
  readOnly: boolean;
  /** Set for a stranger with a link: rights exist in this one interface only, and there only through these pages. */ link: OpenByLink | null;
  /** Set for a token that was made for this one table: what it may do there. null: something else decides. */ chosen(tableId: Id<'table'>): ReadonlySet<TokenRight> | null;
  /** Rules that somebody thinks about and nobody has made yet. */ planned?(tableId: Id<'table'>): readonly RecordRule[];
  /** Why a permission does not count although it was granted. `place` null: the installation. */ limit(permission: Permission, place: Place | null): Reason | null;
}

interface OpenByLink { interfaceId: Id<'interface'>; opens(pageId: Id<'page'>, type: PageConfig['type']): boolean }

const noLimit = (): null => null;
const notChosen = noLimit;
const nobody = (text: string, level: Reason['level'] = 'default'): Who => ({ person: null, fixed: null, nothing: { text, level }, readOnly: true, link: null, chosen: notChosen, limit: noLimit });

/** Never with a token, whatever its owner may do. An extension runs in every base of its workspace, and a token is made for some of them. Emails go to any address, in the name of the whole installation. */
const NOT_WITH_TOKEN: ReadonlySet<Permission> = new Set<Permission>(['access.manage', 'users.manage', 'settings.manage', 'token.create', 'extension.edit', 'mail.send', 'interface.share']);
/** Reading. Export is a way of reading, and for a token it only decides which read budget applies. */
const READ_TOKEN: ReadonlySet<Permission> = new Set<Permission>(['record.read', 'export']);

/**
 * The server acting on its own. None of them can touch roles, rules, tokens or anything of the installation.
 * migration: rewrites stored content after an update. import: builds a base with its content.
 * schedule: looks for records whose time has come; what follows is done by the automation. backup: only reads.
 */
const SYSTEM: Record<Extract<Actor, { kind: 'system' }>['reason'], ReadonlySet<ScopedPermission>> = {
  migration: new Set<ScopedPermission>(['record.read', 'record.create', 'record.update', 'record.delete', 'view.manage', 'schema.manage', 'interface.edit', 'automation.edit', 'base.manage']),
  import: new Set<ScopedPermission>(['record.read', 'record.create', 'record.update', 'comment.create', 'view.manage', 'schema.manage', 'interface.edit', 'automation.edit', 'base.manage']),
  schedule: new Set<ScopedPermission>(['record.read']),
  backup: new Set<ScopedPermission>(['record.read']),
};

export function whoIs(reader: Reader, actor: Actor): Who {
  switch (actor.kind) {
    case 'user': return actor.viewingAs ? viewing(reader, actor.userId, actor.viewingAs) : accountOf(reader, actor.userId);
    case 'token': return token(reader, actor);
    case 'automation': return {
      person: null, fixed: new Set(SCOPED_PERMISSIONS), nothing: null, readOnly: false, link: null, chosen: notChosen,
      limit: (_permission, place) => (place?.baseId === actor.baseId ? null : { text: t('An automation has no rights outside its base'), level: 'default' }),
    };
    case 'system': return { person: null, fixed: SYSTEM[actor.reason], nothing: null, readOnly: !SYSTEM[actor.reason].has('record.update'), link: null, chosen: notChosen, limit: noLimit };
    // Its form is one new record with the fields of that form. `data/forms` builds the gate for it from the published copy, without any grant.
    case 'formLink': return nobody(t('A form by link opens nothing else'));
    case 'viewLink': return byLink(reader, actor);
    // Actors are built by our own code, but a kind this service doesn't know must not get past it.
    default: return nobody(t('Unknown kind of actor'));
  }
}

const PLANNED = 'grpPlanned' as Id<'group'>;
/**
 * Somebody who has this role on the interface and is in this group, and has nothing else. Nobody needs an account for it, and nothing is written.
 * The role and the limits stand for those of the group, as they would be afterwards.
 */
export function plannedWho(reader: Reader, { interfaceId, role, groupId, limits }: Omit<ViewingPlan, 'userId' | 'baseId'>): Who {
  const person = personIn(reader.store, null, groupId ? [groupId] : []);
  const scope = { level: 'interface', id: interfaceId } as const;
  const principal = { type: 'group', id: groupId ?? PLANNED } as const;
  const others = person.roleGrants.filter((grant) => grant.scope.id !== interfaceId || grant.principal.id !== groupId);
  const rules = limits.map((limit): RecordRule => ({ id: `rulPlanned${limit.tableId}`, principal, ...limit }));
  return {
    person: { ...person, groupIds: new Set([principal.id]), roleGrants: [...others, { id: 'graPlanned', principal, scope, role: role as RoleRef }] },
    fixed: null, nothing: null, readOnly: true, chosen: notChosen, limit: noLimit, link: null, planned: (tableId) => rules.filter((rule) => rule.tableId === tableId),
  };
}

/**
 * A stranger with a link to an interface. Nobody's grants count, so only rules for everyone apply, and none of whoever made the link.
 * The stored link counts as well as the actor, so neither can widen the other. It says whether they may change something: then what each page allows.
 */
function byLink(reader: Reader, actor: Extract<Actor, { kind: 'viewLink' }>): Who {
  const stored = reader.store.viewLink(actor.viewLinkId);
  if (!stored?.isOn || stored.interfaceId !== actor.interfaceId) return nobody(t('This link is closed'));
  // A form takes answers in. It has links of its own.
  const opens: OpenByLink['opens'] = (pageId, type) => actor.pageIds.includes(pageId) && type !== 'form' && (type === 'extension' ? stored.pages.get(pageId)?.extension === true : stored.pages.has(pageId));
  const fixed = new Set<ScopedPermission>(['record.read', ...(stored.mayChange ? ['record.create', 'record.update'] as const : []), ...(stored.mayDelete ? ['record.delete'] as const : [])]);
  return { person: null, fixed, nothing: null, readOnly: !stored.mayChange, link: { interfaceId: stored.interfaceId, opens }, chosen: notChosen, limit: noLimit };
}

/** What an account has by itself, without token or "view as". */
export function accountOf(reader: Reader, userId: Id<'user'>): Who {
  if (reader.store.userStatus(userId) !== 'active') return nobody(t('This account is not active'));
  return { person: reader.person(userId), fixed: null, nothing: null, readOnly: false, link: null, chosen: notChosen, limit: noLimit };
}

function token(reader: Reader, actor: Extract<Actor, { kind: 'token' }>): Who {
  // The actor was built when the request came in. The stored token counts as well, so neither can widen the other.
  const stored = reader.store.token(actor.tokenId);
  if (!stored || stored.userId !== actor.userId) return nobody(t('This token no longer exists'), 'token');
  const owner = accountOf(reader, actor.userId);
  if (owner.nothing) return owner;
  const canWrite = actor.canWrite && stored.canWrite;
  const canWriteScripts = actor.canWriteScripts === true && stored.canWriteScripts;
  const bases = new Set(actor.baseIds.filter((id) => stored.baseIds.includes(id)));
  const tables = (actor.tables ?? []).flatMap(({ tableId, rights }) => {
    const both = rights.filter((right) => stored.tables.some((one) => one.tableId === tableId && one.rights.includes(right)));
    return both.length > 0 ? [{ tableId, rights: both }] : [];
  });
  const chosenAt = new Map(tables.map(({ tableId, rights }) => [tableId, new Set(rights)]));
  const allowed = new Map<Id<'base'>, boolean>();
  /** Taking token.create away also stops the tokens that are already there. */
  const mayHaveOne = (baseId: Id<'base'>, place: Place): boolean => {
    const known = allowed.get(baseId) ?? (owner.person !== null && rightsOnPath(owner.person, place.path.slice(0, 2), reader.role).granted.has('token.create'));
    allowed.set(baseId, known);
    return known;
  };
  const refuse = (text: string): Reason => ({ text, level: 'token' });
  return {
    ...owner, readOnly: !tokenWrites({ canWrite, tables }),
    chosen: (tableId) => chosenAt.get(tableId) ?? null,
    limit(permission, place) {
      if (NOT_WITH_TOKEN.has(permission)) return refuse(t('Not possible with a token'));
      const table = place?.path.find((scope) => scope.level === 'table');
      const chosen = table && chosenAt.get(table.id);
      if (!place?.baseId || (!chosen && !bases.has(place.baseId))) return refuse(t('The token does not include this'));
      if (!mayHaveOne(place.baseId, place)) return refuse(t('Its owner may not use tokens in this base any more'));
      if (actor.ai?.refused.includes(permission)) return refuse(t('Not possible for a program with an AI here'));
      if (chosen) return [...chosen].some((right) => TOKEN_RIGHT_PERMISSIONS[right].includes(permission)) ? null : refuse(t('The token was not made for this'));
      if (permission === 'script.edit' && !canWriteScripts) return refuse(t('The token was not made for scripts'));
      return canWrite || READ_TOKEN.has(permission) ? null : refuse(t('The token can only read'));
    },
  };
}

/** The rights of the other person, or of somebody who isn't there yet, only for reading, only in this base and only while the admin manages access there. */
function viewing(reader: Reader, adminId: Id<'user'>, as: ViewingAs): Who {
  const admin = accountOf(reader, adminId);
  const { person } = admin;
  if (!person) return admin;
  const base = reader.livePlace({ level: 'base', id: as.baseId });
  if (!base || !rightsOnPath(person, base.path, reader.role).granted.has('access.manage')) return nobody(t('Viewing as someone else needs the right to manage access in this base'));
  const other = as.userId === null ? plannedWho(reader, as) : accountOf(reader, as.userId);
  if (other.nothing) return other;
  return {
    ...other, readOnly: true,
    limit(permission, place) {
      if (place?.baseId !== as.baseId) return { text: t('Viewing as someone else works in one base only'), level: 'default' };
      // An admin who is limited on one table must not get around that through someone else's eyes.
      if (!rightsOnPath(person, place.path, reader.role).granted.has('access.manage')) return { text: t('Viewing as someone else needs the right to manage access here'), level: 'default' };
      return permission === 'record.read' ? null : { text: t('Viewing as someone else is for reading only'), level: 'default' };
    },
  };
}
