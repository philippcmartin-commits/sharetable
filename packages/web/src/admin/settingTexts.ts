import { t } from '@toastable/shared';
import type { Settings } from '@toastable/shared';

/** One setting: what it is called, its unit, what it does, and what a new installation starts with. */
export type SettingText =
  | { kind: 'number'; label: string; unit: string; text: string; default: number; min: number; max: number }
  | { kind: 'bool'; label: string; unit: string; text: string; default: boolean };

/** Not on the page of the settings: it stands with the state of the server (`NewerVersions.tsx`), and only where there is somebody to ask. */
type ListedSetting = Exclude<keyof Settings, 'askForUpdates'>;
/**
 * The tests compare these defaults with `DEFAULT_SETTINGS` and fail when a setting is missing or has another default.
 * The numbers under "default" here are the same as there.
 */
export const SETTING_TEXTS: { [K in ListedSetting]: SettingText } = {
  requireSecondFactor: {
    kind: 'bool', label: t('Second factor for everyone'), unit: '', default: false,
    text: t('Everyone must set up an authenticator app.'),
  },
  secondFactorOutside: {
    kind: 'bool', label: t('Second factor for clients'), unit: '', default: false,
    text: t('Everyone who has interfaces and nothing else must set up an authenticator app.'),
  },
  sessionIdleMinutes: {
    kind: 'number', label: t('Idle session ends'), unit: t('minutes'), default: 720, min: 5, max: 43_200,
    text: t('A session that sits idle this long is signed out.'),
  },
  sessionMaxHours: {
    kind: 'number', label: t('Session ends after'), unit: t('hours'), default: 720, min: 1, max: 8760,
    text: t('After this long a session ends, however much it is used.'),
  },
  tokenRecordsPerHour: {
    kind: 'number', label: t('API tokens read'), unit: t('records per hour'), default: 5000, min: 0, max: 10_000_000,
    text: t('The most records an API token may read in an hour.'),
  },
  sessionRecordsPerHour: {
    kind: 'number', label: t('People read'), unit: t('records per hour'), default: 100_000, min: 1000, max: 10_000_000,
    text: t('The most records one person may read in an hour.'),
  },
  pageWithoutExport: {
    kind: 'number', label: t('A page shows'), unit: t('records'), default: 100, min: 10, max: 1000,
    text: t('The most records one page may show to someone who cannot export.'),
  },
  uploadMaxMb: {
    kind: 'number', label: t('Largest file'), unit: t('MB'), default: 100, min: 1, max: 2000,
    text: t('The largest file that may be uploaded.'),
  },
  storageMaxGb: {
    kind: 'number', label: t('Files may take'), unit: t('GB'), default: 20, min: 1, max: 10_000,
    text: t('How much space the files of this installation may take.'),
  },
  exportHours: {
    kind: 'number', label: t('Exports stay'), unit: t('hours'), default: 24, min: 1, max: 168,
    text: t('An export is removed this long after it is made.'),
  },
  snapshotsKept: {
    kind: 'number', label: t('Snapshots of each base'), unit: t('snapshots'), default: 14, min: 0, max: 365,
    text: t('How many of the snapshots that are taken by themselves stay. With 0 none are taken. Those that people take stay until they are deleted.'),
  },
  trashDays: {
    kind: 'number', label: t('Trash keeps things'), unit: t('days'), default: 30, min: 1, max: 3650,
    text: t('Things in the trash are removed for good after this long.'),
  },
  historyDays: {
    kind: 'number', label: t('History keeps changes'), unit: t('days'), default: 365, min: 7, max: 3650,
    text: t('The history of a record keeps changes for this long.'),
  },
  runHistoryDays: {
    kind: 'number', label: t('Run log stays'), unit: t('days'), default: 90, min: 1, max: 3650,
    text: t('The log of automation runs keeps entries for this long.'),
  },
  maxChainLength: {
    kind: 'number', label: t('Automation chain'), unit: t('links|of a chain'), default: 10, min: 1, max: 100,
    text: t('An automation that starts another is stopped after this many links.'),
  },
  maxRunsPerRecordPerMinute: {
    kind: 'number', label: t('Runs per record'), unit: t('per minute'), default: 100, min: 1, max: 10_000,
    text: t('More runs of one automation for the same record wait a minute.'),
  },
  parallelAutomations: {
    kind: 'number', label: t('At the same time'), unit: t('automations'), default: 4, min: 1, max: 16,
    text: t('The most automations that may run at once.'),
  },
  clickPauseSeconds: {
    kind: 'number', label: t('Pause after a click'), unit: t('seconds'), default: 2, min: 0, max: 60,
    text: t('After a click, the same button takes no other click for this long.'),
  },
  mailReceivers: {
    kind: 'number', label: t('Receivers of one email'), unit: t('people'), default: 10, min: 1, max: 100,
    text: t('An email of an automation to more people than this isn\'t sent, and its run fails.'),
  },
  mailsPerAutomationPerHour: {
    kind: 'number', label: t('Emails of one automation'), unit: t('per hour'), default: 100, min: 1, max: 100_000,
    text: t('Every receiver counts. An email beyond this isn\'t sent, and its run fails.'),
  },
  mailsPerDay: {
    kind: 'number', label: t('Emails of all automations'), unit: t('per day'), default: 500, min: 0, max: 1_000_000,
    text: t('Every receiver counts. Many mail servers stop an address that sends too much. With 0 no automation sends emails.'),
  },
  noticesPerAutomationPerHour: {
    kind: 'number', label: t('Notifications of one automation'), unit: t('per hour'), default: 500, min: 1, max: 100_000,
    text: t('Every person counts. Beyond this nobody is told, and the run fails.'),
  },
  scriptSeconds: {
    kind: 'number', label: t('A script may run'), unit: t('seconds'), default: 180, min: 1, max: 3600,
    text: t('Then it is stopped, and its run fails. What it has changed until then stays.'),
  },
  scriptMemoryMb: {
    kind: 'number', label: t('Script memory'), unit: t('MB'), default: 512, min: 32, max: 4096,
    text: t('The most memory one script may use. Several can run at once, so this times "At the same time" above has to fit into this computer beside everything else.'),
  },
  scriptFetches: {
    kind: 'number', label: t('Script requests'), unit: t('per run'), default: 50, min: 0, max: 10_000,
    text: t('How often a script may ask other computers in one run. With 0 no script reaches the network.'),
  },
  scriptFetchSeconds: {
    kind: 'number', label: t('Waiting for an answer'), unit: t('seconds'), default: 30, min: 1, max: 600,
    text: t('A single request is given up after this long. The time counts for the script too, so more than "A script may run" has no effect.'),
  },
  viewLinks: {
    kind: 'bool', label: t('Links to interfaces'), unit: '', default: false,
    text: t('Owners can make links with which anybody looks at pages of an interface without an account. Switched off, all these links are closed at once and stay in the lists.'),
  },
  viewLinksMayChange: {
    kind: 'bool', label: t('Changing something by link'), unit: '', default: false,
    text: t('Links can also let people without an account change, create or delete records, where whoever makes the link allows it. Switched off, these links only show their pages.'),
  },
  linkChangesPerLink: {
    kind: 'number', label: t('Changes by one link'), unit: t('per hour'), default: 1000, min: 1, max: 1_000_000,
    text: t('How often something can be changed with one link, from all addresses together. Every try counts.'),
  },
  linkChangesPerAddress: {
    kind: 'number', label: t('Changes from one address'), unit: t('per hour'), default: 200, min: 1, max: 100_000,
    text: t('How often something can be changed by link from one internet address. People in one office often share an address.'),
  },
  formAnswersPerAddress: {
    kind: 'number', label: t('Answers from one address'), unit: t('per hour'), default: 60, min: 1, max: 100_000,
    text: t('How often a form can be sent by link from one internet address. People in one office often share an address.'),
  },
  formAnswersPerLink: {
    kind: 'number', label: t('Answers by one link'), unit: t('per hour'), default: 1000, min: 1, max: 1_000_000,
    text: t('How often a form can be sent by one link, from all addresses together.'),
  },
  formSearchesPerAddress: {
    kind: 'number', label: t('Searches from one address'), unit: t('per hour'), default: 600, min: 10, max: 100_000,
    text: t('How often somebody with a link can search for records that a form offers to choose from.'),
  },
  formSeconds: {
    kind: 'number', label: t('Too quick for a person'), unit: t('seconds'), default: 3, min: 0, max: 60,
    text: t('A form by link that is sent sooner than this after opening comes from a robot. It is not saved, and the robot is not told.'),
  },
  formFileMaxMb: {
    kind: 'number', label: t('Largest file by link'), unit: t('MB'), default: 20, min: 1, max: 2000,
    text: t('The largest file that somebody with a link may send. "Largest file" above counts too.'),
  },
  formFilesPerAnswer: {
    kind: 'number', label: t('Files in one answer'), unit: t('files'), default: 10, min: 1, max: 100,
    text: t('The most files that one answer by link may have.'),
  },
  formFilesPerAddress: {
    kind: 'number', label: t('Files from one address'), unit: t('per hour'), default: 60, min: 1, max: 100_000,
    text: t('How many files can be sent by link from one internet address.'),
  },
  keepAwake: {
    kind: 'bool', label: t('Keep this computer awake'), unit: '', default: false,
    text: t('While Toastable runs, the computer it runs on doesn’t go to sleep by itself. Closing a laptop still sends it to sleep, and its battery empties sooner.'),
  },
  errorReports: {
    kind: 'bool', label: t('Offer to send error reports'), unit: '', default: true,
    text: t('When something fails, people with more than an interface can write to those who make Toastable, with their own mail program. Toastable itself sends nothing.'),
  },
  formFilesMbPerDay: {
    kind: 'number', label: t('Files by link'), unit: t('MB per day'), default: 2000, min: 1, max: 1_000_000,
    text: t('What all links together may bring in within a day, so that strangers cannot fill the disk.'),
  },
};

/** The order and headings of the form. */
export const SETTING_GROUPS: readonly { title: string; keys: readonly ListedSetting[] }[] = [
  { title: t('Signing in'), keys: ['requireSecondFactor', 'secondFactorOutside', 'sessionIdleMinutes', 'sessionMaxHours'] },
  { title: t('Reading limits'), keys: ['tokenRecordsPerHour', 'sessionRecordsPerHour', 'pageWithoutExport'] },
  { title: t('Files'), keys: ['uploadMaxMb', 'storageMaxGb'] },
  { title: t('The computer'), keys: ['keepAwake'] },
  { title: t('When something fails'), keys: ['errorReports'] },
  { title: t('Keeping'), keys: ['exportHours', 'snapshotsKept', 'trashDays', 'historyDays', 'runHistoryDays'] },
  { title: t('Automations'), keys: ['maxChainLength', 'maxRunsPerRecordPerMinute', 'parallelAutomations', 'clickPauseSeconds', 'mailReceivers', 'mailsPerAutomationPerHour', 'mailsPerDay', 'noticesPerAutomationPerHour'] },
  { title: t('Scripts'), keys: ['scriptSeconds', 'scriptMemoryMb', 'scriptFetches', 'scriptFetchSeconds'] },
  { title: t('Interfaces by link'), keys: ['viewLinks', 'viewLinksMayChange', 'linkChangesPerLink', 'linkChangesPerAddress'] },
  { title: t('Forms by link'), keys: ['formAnswersPerAddress', 'formAnswersPerLink', 'formSearchesPerAddress', 'formSeconds', 'formFileMaxMb', 'formFilesPerAnswer', 'formFilesPerAddress', 'formFilesMbPerDay'] },
];
