import { z } from 'zod';
import { DEFAULT_RUN_SETTINGS, DEFAULT_SCRIPT_LIMITS } from '../automation/runs.ts';
import { READ_LIMITS } from './recordLimits.ts';

const whole = (min: number, max: number) => z.int().min(min).max(max);

/** Settings of the whole installation. Opening the network is not here. Updates neither: they are done on the server itself, and `askForUpdates` only says whether to look for them. */
export const settingsSchema = z.strictObject({
  requireSecondFactor: z.boolean(), /** Of everybody who has nothing but interfaces, as clients do. */ secondFactorOutside: z.boolean(),
  sessionIdleMinutes: whole(5, 43_200), sessionMaxHours: whole(1, 8760),
  tokenRecordsPerHour: whole(0, 10_000_000), sessionRecordsPerHour: whole(1000, 10_000_000), pageWithoutExport: whole(10, 1000),
  uploadMaxMb: whole(1, 2000), storageMaxGb: whole(1, 10_000),
  exportHours: whole(1, 168), /** Of each base, only those taken by themselves. 0: none are. */ snapshotsKept: whole(0, 365), trashDays: whole(1, 3650), historyDays: whole(7, 3650), runHistoryDays: whole(1, 3650),
  maxChainLength: whole(1, 100), maxRunsPerRecordPerMinute: whole(1, 10_000), parallelAutomations: whole(1, 16), clickPauseSeconds: whole(0, 60),
  mailReceivers: whole(1, 100), mailsPerAutomationPerHour: whole(1, 100_000), mailsPerDay: whole(0, 1_000_000), noticesPerAutomationPerHour: whole(1, 100_000),
  scriptSeconds: whole(1, 3600), scriptMemoryMb: whole(32, 4096), scriptFetches: whole(0, 10_000), scriptFetchSeconds: whole(1, 600),
  formAnswersPerAddress: whole(1, 100_000), formAnswersPerLink: whole(1, 1_000_000), formSearchesPerAddress: whole(10, 100_000), formSeconds: whole(0, 60),
  /** Whether links may show interfaces to people without an account. */ viewLinks: z.boolean(), /** Whether such links may also let them change something. */ viewLinksMayChange: z.boolean(),
  /** By link, in an hour. */ linkChangesPerLink: whole(1, 1_000_000), linkChangesPerAddress: whole(1, 100_000),
  keepAwake: z.boolean(), /** Whether people are offered to send a report about an error. Nothing is sent by the server. */ errorReports: z.boolean(), /** Once a day, at the page of the project. */ askForUpdates: z.boolean(),
  formFileMaxMb: whole(1, 2000), formFilesPerAnswer: whole(1, 100), formFilesPerAddress: whole(1, 100_000), formFilesMbPerDay: whole(1, 1_000_000),
});
export type Settings = z.infer<typeof settingsSchema>;

export const DEFAULT_SETTINGS: Settings = {
  requireSecondFactor: false, secondFactorOutside: false, sessionIdleMinutes: 12 * 60, sessionMaxHours: 30 * 24,
  tokenRecordsPerHour: READ_LIMITS.tokenRecordsPerHour, sessionRecordsPerHour: READ_LIMITS.sessionRecordsPerHour, pageWithoutExport: READ_LIMITS.pageWithoutExport,
  uploadMaxMb: 100, storageMaxGb: 20, exportHours: 24, snapshotsKept: 14, trashDays: 30, historyDays: 365, runHistoryDays: 90,
  viewLinks: false, viewLinksMayChange: false, linkChangesPerLink: 1000, linkChangesPerAddress: 200, keepAwake: false, errorReports: true, askForUpdates: false,
  ...DEFAULT_RUN_SETTINGS,
  scriptSeconds: DEFAULT_SCRIPT_LIMITS.seconds, scriptMemoryMb: DEFAULT_SCRIPT_LIMITS.memoryMb,
  scriptFetches: DEFAULT_SCRIPT_LIMITS.fetches, scriptFetchSeconds: DEFAULT_SCRIPT_LIMITS.fetchSeconds,
  formAnswersPerAddress: 60, formAnswersPerLink: 1000, formSearchesPerAddress: 600, formSeconds: 3,
  formFileMaxMb: 20, formFilesPerAnswer: 10, formFilesPerAddress: 60, formFilesMbPerDay: 2000,
};
