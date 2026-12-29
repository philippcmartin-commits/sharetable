import { expect, it } from 'vitest';
import { ROUTES } from '@toastable/shared';
import type { AccessRouteName, AccountRouteName, AirtableRouteName, AiRouteName, OverviewRouteName, AutomationRouteName, BackupRouteName, BaserowRouteName, ExtensionRouteName, FormRouteName, MovingInRouteName, MovingRouteName, NetworkRouteName, NotificationRouteName, PageRouteName, RecordRouteName, Route, RouteName, StructureRouteName, SyncRouteName, UpdateRouteName } from '@toastable/shared';
import type { SharingRouteName, SsoRouteName, TableLinkRouteName, ViewLinkRouteName } from '@toastable/shared';
import { ACTORS, MARK, newSite } from './cast.ts';
import type { ActorName, Reply, Send, Site, Things } from './cast.ts';
import { checkConditions, sendWithout } from './conditions.ts';

/** What someone gets: it works, or one of three refusals. */
export type Answer = 'yes' | 'notSignedIn' | 'notFound' | 'notAllowed';
export type Expected = Record<ActorName, Answer>;
export interface Case {
  expected: Expected;
  /** Path after /api/v1 and body. May prepare something of the person's own first. */ request(t: Things, actor: ActorName, send: Send, site: Site): unknown[] | Promise<unknown[]>;
  /** The code that means "it got through" where the example can't work, for example a wrong code. */ through?: string;
  /** What one of them does makes no difference to the next, so one server is enough for all. */ alone?: true;
  /** The one name that also someone with an interface only gets to read here, once. */ forInterfaces?: string;
}

const LADDER = ['viewer', 'commenter', 'editor', 'creator', 'owner', 'boss'] as const;
type Step = (typeof LADDER)[number];
const reaches = (step: Step, from: Step): boolean => LADDER.indexOf(step) >= LADDER.indexOf(from);
interface More { tokens?: 'read' | 'write'; /** Reads, whatever its method. */ reads?: boolean; but?: Partial<Expected> }

/*
 * What everyone should get, written down from the rules in words (decision 002) and not taken from ROUTES. If someone loosens a guard there, a test here fails.
 */
/** Something in the base or, with `scope: 'table'`, in the one table. `from`: the lowest role that may. */
function inside(scope: 'base' | 'table', from: Step, { tokens, reads = false, but = {} }: More = {}): Expected {
  const roles = Object.fromEntries(LADDER.map((step) => [step, reaches(step, from) ? 'yes' : 'notAllowed'])) as Record<Step, Answer>;
  return {
    stranger: 'notSignedIn', outsider: 'notFound', shutOut: 'notFound', manager: 'notFound', pageOnly: 'notFound', ...roles,
    tableOnly: scope === 'table' ? roles.viewer : 'notFound', archivist: roles.viewer, settingsOnly: 'notFound',
    readToken: tokens === 'read' ? 'yes' : 'notAllowed', writeToken: tokens ? 'yes' : 'notAllowed', otherToken: tokens ? 'notFound' : 'notAllowed', lapsedToken: tokens ? 'notFound' : 'notAllowed',
    tableToken: !tokens ? 'notAllowed' : scope === 'table' ? 'yes' : 'notFound', besideToken: tokens ? 'notFound' : 'notAllowed',
    viewingAs: reads ? roles.viewer : 'notAllowed', ...but,
  };
}
export const inBase = (from: Step, more?: More): Expected => inside('base', from, more);
export const inTable = (from: Step, more?: More): Expected => inside('table', from, more);
/** On the workspace itself, where only the first admin has a role. */
export const inWorkspace = ({ reads = false }: { reads?: boolean } = {}): Expected =>
  ({ ...inBase('boss', { reads }), viewer: 'notFound', commenter: 'notFound', editor: 'notFound', creator: 'notFound', owner: 'notFound', archivist: 'notFound', viewingAs: reads ? 'notFound' : 'notAllowed' });
const each = (answer: (actor: ActorName) => Answer): Expected => Object.fromEntries(ACTORS.map((actor) => [actor, answer(actor)])) as Expected;
const isToken = (actor: ActorName): boolean => actor.endsWith('Token');
/** Users and settings of the installation. */
export const installation = (permission: 'users' | 'settings'): Expected =>
  each((actor) => (actor === 'stranger' ? 'notSignedIn' : actor === 'boss' || actor === (permission === 'users' ? 'manager' : 'settingsOnly') ? 'yes' : 'notAllowed'));
/** Everyone who is signed in, for themselves. `reads` also while viewing as someone else. */
export const own = ({ reads = false, tokens = false }: { reads?: boolean; tokens?: boolean } = {}): Expected =>
  each((actor) => (actor === 'stranger' ? 'notSignedIn' : (isToken(actor) && !tokens) || (actor === 'viewingAs' && !reads) ? 'notAllowed' : 'yes'));
/** Before signing in. Tokens never work there. */
export const open = (answer: Answer = 'yes'): Expected => each((actor) => (isToken(actor) ? 'notAllowed' : answer));

const OUTSIDE: ReadonlySet<ActorName> = new Set<ActorName>(['stranger', 'outsider', 'shutOut', 'manager', 'pageOnly', 'settingsOnly', 'lapsedToken']);
/** Written by every request, also by a refused one: how often someone tried, and the audit log. When a session was used last is left out below. */
const TRACES: ReadonlySet<string> = new Set(['audit_log', 'rate_limits']);
/** Everything else that is stored, as text per table. */
export function stored({ db }: Site): Record<string, string> {
  const tables = db.prepare("SELECT name FROM sqlite_schema WHERE type = 'table' AND name NOT LIKE 'sqlite_%'").all().map(({ name }) => String(name)).filter((name) => !TRACES.has(name));
  return Object.fromEntries(tables.map((name) => [name, JSON.stringify(db.prepare(`SELECT * FROM ${name}`).all().map((row) => ({ ...row, last_used_at: null })))]));
}
const got = (reply: Reply, through: string | undefined): string => (reply.status === 200 || (through && reply.code === through) ? 'yes' : `${reply.code ?? reply.status}`);

/** A new file of routes needs a test file here, or this line does not compile. */
type Tested = AccountRouteName | AccessRouteName | StructureRouteName | RecordRouteName | NotificationRouteName | AutomationRouteName | PageRouteName | FormRouteName | NetworkRouteName | AiRouteName | BackupRouteName | MovingRouteName | MovingInRouteName | BaserowRouteName | AirtableRouteName
  | OverviewRouteName | ExtensionRouteName | SyncRouteName | UpdateRouteName | SsoRouteName | SharingRouteName | ViewLinkRouteName | TableLinkRouteName;
export const nothingLeftOut: [RouteName] extends [Tested] ? true : never = true;

export function everyRoute(cases: Partial<Record<RouteName, Case>>): void {
  it.each(Object.entries(cases) as [RouteName, Case][])('%s', async (name, { expected, request, through, alone, forInterfaces }) => {
    const { method, path }: Route = ROUTES[name];
    const ask = async (site: Site, actor: ActorName, send = site.send): Promise<Reply> => {
      const [asked, body] = await request(site.t, actor, site.send, site) as [string, unknown];
      const before = expected[actor] === 'yes' ? null : stored(site);
      expect(`/api/v1${asked.split('?')[0]}`).toMatch(new RegExp(`^${path.replace(/:\w+/g, '[^/]+')}$`));
      const reply = await send(actor, method, asked, body);
      if (before) expect(stored(site), `the refused request of ${actor} changed something`).toEqual(before);
      return reply;
    };
    const answers = {} as Record<ActorName, string>;
    const site = await newSite();
    for (const actor of ACTORS.filter((one) => expected[one] !== 'yes')) {
      const reply = await ask(site, actor);
      answers[actor] = got(reply, through);
      expect(reply.text, `${actor} learns something from the refusal`).not.toContain(MARK);
    }
    const [asked, body] = await request(site.t, 'boss', site.send, site) as [string, unknown];
    await checkConditions(name, site, (actor) => site.send(actor, method, asked, body), () => stored(site));
    for (const actor of ACTORS.filter((one) => expected[one] === 'yes')) {
      // What someone changed must not decide what the next one gets.
      const fresh = method === 'GET' || alone ? site : await newSite();
      const reply = await ask(fresh, actor, actor === 'boss' ? sendWithout(name, fresh) : fresh.send);
      answers[actor] = got(reply, through);
      const beyond = actor === 'pageOnly' && forInterfaces ? reply.text.replace(forInterfaces, '') : reply.text;
      if (OUTSIDE.has(actor)) expect(beyond, `${actor} sees something of the base`).not.toContain(MARK);
      if (fresh !== site) await fresh.stop();
    }
    await site.stop();
    expect(answers).toEqual(expected);
  }, 30_000);
}
