import { DEFAULT_SCRIPT_LIMITS, newId } from '@toastable/shared';
import type { Id, ScriptLimits, Settings } from '@toastable/shared';
import { runnerCommand } from '../../../script-runner/src/index.ts';
import type { ChangeParts } from '../access/changes/check.ts';
import { createAccessChanges } from '../access/changes/index.ts';
import { keepingHolders } from '../access/holders.ts';
import { accessNewsOf } from '../access/news.ts';
import { managersOf, ownersOf } from '../access/owners.ts';
import { powersOf } from '../access/powers.ts';
import { countPeople, peopleInBase } from '../access/people.ts';
import { limitRestored } from '../access/restored.ts';
import { createOpening } from '../access/opening.ts';
import { createAccessService } from '../access/service.ts';
import { accountData, currentAiSettings, currentSettings, noteAiUse, passwordHasher, writeAudit } from '../accounts/index.ts';
import type { Accounts, PasswordHasher } from '../accounts/index.ts';
import { createAccessStore } from '../data/access/store.ts';
import { UploadSlots } from '../data/attachments/slots.ts';
import { recalculate } from '../data/calculation/recalculate.ts';
import { Backups } from '../backup/service.ts';
import { Exports } from '../data/exports/exports.ts';
import { FileFolder } from '../data/files/folder.ts';
import { StorageUse } from '../data/files/storage.ts';
import { Moving } from '../data/moving/moving.ts';
import { AutomaticSnapshots } from '../data/moving/snapshots/automatic.ts';
import { SnapshotFolder } from '../data/moving/snapshots/folder.ts';
import { OverviewCounts } from '../data/overview/counts.ts';
import { pagePlaces } from '../data/pages/stored.ts';
import { ReadBudget } from '../data/query/budget.ts';
import { Cursors } from '../data/query/cursors.ts';
import { recordMatches } from '../data/query/matches.ts';
import { RecordStore } from '../data/records/store.ts';
import { keepingApprovals } from '../data/viewLinks/approvals.ts';
import { personNow } from '../data/viewLinks/open.ts';
import { changedNow } from '../data/viewLinks/warnings.ts';
import { tablesByLink } from '../data/viewLinks/index.ts';
import { accessHandlers } from '../handlers/access.ts';
import { aiHandlers } from '../handlers/ai.ts';
import { airtableHandlers } from '../handlers/airtable.ts';
import { accountHandlers, accountPorts, sessionLook } from '../handlers/accounts.ts';
import { attachmentHandlers } from '../handlers/attachments.ts';
import { scriptAccess } from '../automation/secrets.ts';
import { AutomationService } from '../automation/service.ts';
import { Scripts } from '../automation/scripts/service.ts';
import type { ScriptsOptions } from '../automation/scripts/service.ts';
import { automationHandlers } from '../handlers/automations.ts';
import { backupHandlers } from '../handlers/backups.ts';
import { baserowHandlers } from '../handlers/baserow.ts';
import { commentHandlers } from '../handlers/comments.ts';
import { extensionHandlers } from '../handlers/extensions.ts';
import { exportHandlers } from '../handlers/exports.ts';
import { formHandlers } from '../handlers/forms.ts';
import { openApiHandlers } from '../handlers/openApi/handlers.ts';
import { mailHandlers } from '../handlers/mail.ts';
import { duplicateHandlers } from '../handlers/duplicate.ts';
import { movingHandlers } from '../handlers/moving.ts';
import { movingInHandlers } from '../handlers/movingIn.ts';
import { networkHandlers } from '../handlers/network.ts';
import { notificationHandlers } from '../handlers/notifications.ts';
import { overviewDays, overviewHandlers } from '../handlers/overview.ts';
import { pageHandlers } from '../handlers/pages.ts';
import { recordHandlers } from '../handlers/records.ts';
import { sharingHandlers } from '../handlers/sharing.ts';
import { runHandlers } from '../handlers/runs.ts';
import { secretHandlers } from '../handlers/secrets.ts';
import { statusHandlers } from '../handlers/status.ts';
import { updateHandlers } from '../handlers/updates.ts';
import { syncHandlers } from '../handlers/syncs.ts';
import { ssoHandlers } from '../handlers/sso.ts';
import { structureHandlers } from '../handlers/structure.ts';
import { viewLinkHandlers } from '../handlers/viewLinks.ts';
import type { Handlers } from '../http/server.ts';
import type { Ports } from '../http/ports.ts';
import type { AiDoor } from '../mcp/door.ts';
import { joinLinkOf, reachOf } from '../network/join.ts';
import { Live } from '../live/live.ts';
import { AirtableMoves } from '../moving/airtable/service.ts';
import type { Addresses } from '../moving/airtable/api.ts';
import type { WebParts } from '../moving/baserow/read.ts';
import { Drafts } from '../moving/files/drafts.ts';
import { WorkPlace } from '../moving/files/place.ts';
import { Outgoing } from '../moving/zip/outgoing.ts';
import type { Asked } from '../accounts/forgotten.ts';
import { AskedForPassword } from '../mail/asked.ts';
import { Post } from '../mail/post.ts';
import type { SmtpOptions } from '../mail/smtp.ts';
import type { Awake } from './awake.ts';
import type { DataFolder } from './dataFolder.ts';
import type { AskOptions } from '../sso/provider/ask.ts';
import { SyncService } from '../syncs/service.ts';
import type { Updates } from '../updates/updates.ts';
import { tellingLive } from './telling.ts';
import { BACKUP_THREAD, PROGRAM_FOLDER, RUNNER, VERSION } from './program.ts';
import { updateParts } from './updateParts.ts';
import type { UpdateSource } from './updateParts.ts';

/** As the app writes sizes. */
const MB = 1_000_000;
export interface WireOptions {
  folder: Pick<DataFolder, 'path' | 'db' | 'encryptionKey' | 'attachments' | 'exports' | 'snapshots' | 'moving'>;
  clock: () => number;
  log(entry: Record<string, unknown>): void;
  /** Tests take a cheaper one. */ passwords?: PasswordHasher;
  /** The door for other devices. Only `start.ts` has one, because it opens a port. */ network?: Parameters<typeof networkHandlers>[0]['network'];
  /** Keeps the computer awake if that is wanted. Only `start.ts` has one, because it starts a program. */ awake?: Pick<Awake, 'state' | 'refresh'>;
  /** Where the server is reached, for links in mails. Asked when a mail is sent, because the port is only known once it is open. */ address?: () => string;
  /** For tests: how much space a folder has. */ freeBytes?: (folder: string) => number;
  /** Limits and certificates for the mail server. For tests. */ smtp?: SmtpOptions;
  /** Tests take a fixed one. */ serverZone?: string;
  /** For tests: how other programs are read. */ reading?: WebParts;
  /** Tests have an Airtable of their own, and must never ask the real one. */ airtable?: Addresses;
  /** What can install a newer version. For tests also another version, project and GitHub than the real ones. */ updates?: UpdateSource;
  /** For tests: an invented provider with its certificate. */ sso?: AskOptions;
  /** For tests: another program than the real runner, and how it is treated. */
  scripts?: Partial<Pick<ScriptsOptions, 'command' | 'network' | 'startMs' | 'idleMs' | 'priority'>>;
}
export interface Parts {
  accounts: Accounts; store: RecordStore; files: FileFolder; exports: Exports; exportFiles: FileFolder;
  moving: Moving; snapshots: AutomaticSnapshots; /** Files on their way in or out. */ workPlace: WorkPlace; drafts: Drafts; outgoing: Outgoing;
  automations: AutomationService; syncs: SyncService; handlers: Handlers; ports: Ports; live: Live; post: Post; asked: AskedForPassword; backups: Backups; overview: OverviewCounts; updates: Updates; uploadLimit(): number;
  /** What the door for programs with an AI has to know. Give `aiDoor(ai)` to `buildServer`. */ ai: AiDoor;
}

const NO_DOOR: NonNullable<WireOptions['network']> = { answer: () => ({ network: { kind: 'off' }, addresses: [], problem: null, authority: null, joinLink: null }), names: () => ['localhost'], changed: () => {} };

/** Puts all parts together. The only place that knows every one of them. Opens no port. The only timer is that of the live updates, which doesn't keep a process running. */
export function wire({ folder, clock, log, passwords = passwordHasher(), address = () => 'http://localhost', smtp = {}, serverZone = Temporal.Now.timeZoneId(), scripts, network = NO_DOOR, ...more }: WireOptions): Parts {
  const { awake, freeBytes, reading = {}, airtable } = more;
  const { db, encryptionKey } = folder;
  const failed = (job: string, error: unknown): void => { log({ at: new Date(clock()).toISOString(), job, error: stackOf(error) }); };
  /** What somebody who is not here would see through the base. A session that doesn't exist has no other rights than the person. */
  const gatesNow = () => {
    const gateFor = access.createGates({ via: 'base' }, 'app');
    return (userId: Id<'user'>) => gateFor({ kind: 'user', userId, sessionId: newId('session') });
  };
  const accessStore = createAccessStore(db);
  const now = (): Date => new Date(clock());
  const store = new RecordStore({
    opening: createOpening({ store: accessStore, now }),
    db, clock, recalculate, gatesNow, ownersNow: (baseId) => ownersOf(accessStore, baseId), managersNow: (baseId) => managersOf(accessStore, baseId), accessNews: (actor) => accessNewsOf(accessStore, actor), maxRecordsInMemory: 500_000,
    mayShareNow: (userId, id) => access.can({ kind: 'user', userId, sessionId: newId('session') }, 'interface.share', { level: 'interface', id }).allowed,
    beforeStructure: (baseId) => { automations.beforeStructure(baseId); },
    onListenerError: (error) => { failed('after a save', error); },
  });
  const access = createAccessService({ store: accessStore, recordMatches: (...asked) => recordMatches(store, ...asked) });
  const aroundRule: ChangeParts['aroundRule'] = (baseId, by, work) => {
    const { value, touched } = keepingApprovals(store, baseId, by, work);
    return { ...value, warnings: changedNow(store, { gate: { userId: by }, may: (permission, scope) => access.can(personNow(by), permission, scope).allowed }, touched) };
  };
  const changes = createAccessChanges({ store: accessStore, now, aroundRule });
  const accounts: Accounts = { data: accountData(db), access, changes, keepHolders: (change) => { keepingHolders(accessStore, change); }, powers: (userId) => powersOf(accessStore, userId), passwords, encryptionKey, clock: now };
  const settings = (): Settings => currentSettings(accounts);

  const budget = new ReadBudget({
    limits: settings, clock,
    onFirstRefusal: ({ actor, userId, tableId, limit }) => {
      writeAudit(accounts, { userId, action: 'readLimitReached', targetId: tableId, details: { limit, ...(actor.kind === 'token' ? { apiToken: actor.tokenId } : {}) } });
    },
  });
  const files = new FileFolder(folder.attachments);
  const content = { db, store, clock, access, createGate: access.createGate, reads: { store, cursors: new Cursors(clock), budget } };
  const exportFiles = new FileFolder(folder.exports);
  const storageBytes = (): number => settings().storageMaxGb * 1000 * MB;
  const use = new StorageUse();
  const exports = new Exports({ store, use, files: exportFiles, limits: () => ({ storageBytes: storageBytes(), hours: settings().exportHours }), onError: (error) => { failed('export', error); } });
  const uploadLimit = (): number => settings().uploadMaxMb * MB;
  const uploads = { files, slots: new UploadSlots(use), limits: () => ({ fileBytes: uploadLimit(), storageBytes: storageBytes() }) };
  const live = new Live({ store, readLimits: settings, createGate: access.createGate, access, session: sessionLook(accounts), log: (error) => { log({ at: now().toISOString(), job: 'live', error }); } });
  /** For what an automation does later in the name of somebody. */
  const mayInBase = (right: 'script.edit' | 'mail.send') => (userId: Id<'user'>, baseId: Id<'base'>): boolean =>
    access.can({ kind: 'user', userId, sessionId: newId('session') }, right, { level: 'base', id: baseId }).allowed;
  const [isAuthor, maySend] = [mayInBase('script.edit'), mayInBase('mail.send')];
  const runScripts = new Scripts({
    command: (memoryMb) => runnerCommand(memoryMb, RUNNER),
    ...scripts, ...scriptAccess({ store, encryptionKey, isAuthor }), store, files, address, createGate: (actor) => access.createGate(actor, { via: 'base' }, 'automation'), parallel: () => settings().parallelAutomations,
    limits: () => scriptLimits(settings()), onError: (error) => { failed('scripts', error); },
  });
  const automations = new AutomationService({
    scripts: runScripts, sending: { maySend, mailsWait: () => { post.hurry(); }, told: (people) => { for (const userId of people) live.inboxChanged(userId); } },
    store, createGate: access.createGate, limits: settings, address, onError: (error) => { failed('automations', error); },
    tell: {
      automationsChanged: (baseId) => { live.automationsChanged(baseId); }, runsChanged: (baseId, runs) => { live.runsChanged(baseId, runs); },
      inboxChanged: (userId) => { live.inboxChanged(userId); },
    },
  });
  const syncs = new SyncService({
    store, files: { files, use, storageBytes }, holderOf: (userId) => {
      const actor = { kind: 'user', userId, sessionId: newId('session') } as const;
      return { gate: access.createGate(actor, { via: 'base' }, 'app'), may: (permission, scope) => access.can(actor, permission, scope).allowed };
    },
    onError: (error) => { failed('syncs', error); }, inboxChanged: (userId) => { live.inboxChanged(userId); },
  });
  const building = { ...content, automations, automationsChanged: (baseId: Id<'base'>) => { live.automationsChanged(baseId); } };
  const moving = new Moving({
    store, files, use, storageBytes, snapshots: new SnapshotFolder(folder.snapshots, encryptionKey), onError: (error) => { failed('moving', error); },
    limitRestored: ({ renewal, ...restored }) => { limitRestored(accessStore, { ...restored, renew: (kind, old) => renewal.id(kind, old), inside: (value) => renewal.inside(value) }); },
    opened: () => { live.accessChanged(); }, removing: (work) => backups.cleaning(work),
  });
  const workPlace = new WorkPlace({ folder: folder.moving, use, measure: () => use.free(db, storageBytes()) });
  const airtableMoves = new AirtableMoves({ moving, place: workPlace, clock, ...(airtable ? { addresses: airtable } : {}) });
  const drafts = new Drafts({ place: workPlace, clock, fileBytes: uploadLimit });
  const outgoing = new Outgoing({ moving, place: workPlace, files, clock, hours: () => settings().exportHours });
  const post = new Post({ store, accounts, gateOf: (userId) => gatesNow()(userId), maySend, address, serverZone, smtp, network: () => network.answer(), onError: (error) => { failed('mail', error); } });
  const asked = new AskedForPassword({ accounts, send: () => { post.hurry(); }, onError: (error) => { failed('mail', error); } });
  const linksByMail = { send: () => { post.hurry(); }, ask: (one: Asked) => { asked.add(one); } };
  const backups = new Backups({
    store, accounts, data: folder.path, program: PROGRAM_FOLDER, thread: BACKUP_THREAD, serverZone, switchOnHeld: () => automations.switchOnHeld(), inboxChanged: (userId) => { live.inboxChanged(userId); },
    onError: (error) => { failed('backup', error); }, ...(freeBytes ? { freeBytes } : {}),
  });
  const overview = new OverviewCounts({ store, peopleIn: (baseId, breaks) => countPeople(accessStore, baseId, breaks), runDays: () => overviewDays(settings()).runs, onError: (error) => { failed('overview', error); } });
  const { news, updates, reportsTo } = updateParts({ accounts, db, clock, isOn: () => settings().askForUpdates, onError: (error) => { failed('news', error); } }, more.updates);
  const joinLink = (secret: string): string | null => joinLinkOf(network.answer(), secret);
  const versions = updateHandlers({ ...content, accounts, news, updates, reportsTo: () => (settings().errorReports ? reportsTo : null) });
  return {
    accounts, store, files, exports, exportFiles, moving, snapshots: new AutomaticSnapshots(db, moving, clock), workPlace, drafts, outgoing, automations, syncs, live, post, asked, backups, overview, updates, uploadLimit,
    ai: { settings: () => currentAiSettings(accounts), tokenName: (id) => accounts.data.tokens.nameOf(id), used: (token, use) => { noteAiUse(accounts, token, use); } },
    ports: { access, ...accountPorts(accounts), baseOf: (id) => store.memory.baseOf(id), ...pagePlaces(db), log: (entry) => { log({ ...entry }); }, now: clock },
    handlers: {
      ...tellingLive(accountHandlers(accounts, versions.installedFor, linksByMail, joinLink, updates.answer.isPossible),
        { check: () => { live.check(); }, accessChanged: () => { backups.accessChanged(); live.accessChanged(); } }, () => { awake?.refresh(); }),
      ...tellingLive(ssoHandlers({ accounts, clock, address, ask: more.sso ?? {}, onProblem: (provider, problem) => { log({ at: now().toISOString(), job: 'sso', provider, problem }); } }),
        { check: () => { live.check(); }, accessChanged: () => { live.accessChanged(); } }, () => {}),
      ...accessHandlers({ accounts, store: accessStore, changes, accessChanged: () => { backups.accessChanged(); live.accessChanged(); } }),
      ...sharingHandlers({ accounts, joinLink, byLink: (place) => tablesByLink(store, place), mailsWait: () => { post.hurry(); }, accessChanged: () => { backups.accessChanged(); live.accessChanged(); } }),
      ...structureHandlers({ ...building, uploads, automations: automations.port }),
      ...openApiHandlers(content),
      ...recordHandlers({ ...content, copies: { files, use, storageBytes } }),
      ...commentHandlers(content),
      ...notificationHandlers({ ...content, serverZone, inboxChanged: (userId) => { live.inboxChanged(userId); } }),
      ...automationHandlers(building),
      ...runHandlers({ ...building, limits: settings, mailsWait: () => { post.hurry(); } }),
      ...syncHandlers({ ...content, syncs }),
      ...pageHandlers({ ...building, interfacesChanged: (baseId) => { live.interfacesChanged(baseId); } }),
      ...extensionHandlers(content),
      ...secretHandlers({ ...building, encryptionKey, isAuthor, people: (actor, baseId) => peopleInBase(accessStore, actor, baseId) }),
      ...aiHandlers(accounts),
      ...mailHandlers({ store, accounts, post }),
      ...networkHandlers({ store, accounts, network }),
      ...versions.handlers,
      ...statusHandlers({ store, accounts, live, dataFolder: folder.path, version: VERSION, startedAt: now(), address, awake: () => awake?.state ?? 'off' }),
      ...overviewHandlers({ ...content, accounts, counts: overview, dataFolder: folder.path }),
      ...backupHandlers({ backups, accounts }),
      ...attachmentHandlers({ ...content, ...uploads }),
      ...formHandlers({ ...uploads, store, access, budget, accounts, log }),
      ...viewLinkHandlers({ ...content, files, accounts, reach: () => reachOf(network.answer()), interfacesChanged: (baseId) => { live.interfacesChanged(baseId); } }),
      ...exportHandlers({ ...content, exports, exportFiles }),
      ...movingHandlers({ ...content, moving }),
      ...duplicateHandlers({ ...content, moving }),
      ...movingInHandlers({ ...content, accessStore, moving, drafts, outgoing, now }),
      ...airtableHandlers({ access, people: accessStore, moving, airtable: airtableMoves }),
      ...baserowHandlers({ access, accessStore, accounts, moving, workPlace, now, web: reading }),
    },
  };
}
const scriptLimits = ({ scriptSeconds, scriptMemoryMb, scriptFetches, scriptFetchSeconds }: Settings): ScriptLimits =>
  ({ seconds: scriptSeconds, memoryMb: scriptMemoryMb, fetches: scriptFetches, fetchSeconds: scriptFetchSeconds, recordsPerBatch: DEFAULT_SCRIPT_LIMITS.recordsPerBatch });
export const stackOf = (error: unknown): string => (error instanceof Error ? error.stack ?? error.message : 'unknown');
