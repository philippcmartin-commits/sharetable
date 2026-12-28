import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { hasOtherThings, makeDataFolder, needFolderForData } from './folders.ts';
import type { Job } from './install.ts';
import { isVersion } from './place.ts';
import type { Place, Settings } from './place.ts';
import { Refusal } from './refusal.ts';
import { isSameCommand } from './systems/system.ts';
import { canGoBack, hasTables, isMoving, lackOf, lostTables } from './tables.ts';
import type { Lack } from './tables.ts';

/** What is left of a ShareTable that is or was installed in this folder. */
export interface Found {
  /** The one that ran last. null: nothing says it any more. */ version: string | null;
  settings: Settings | null;
  /** Only the person knows where the tables are: the settings are lost, or there are no whole tables in the folder that they name. */ asksForTables: boolean;
  /** What is wrong with those that the settings name. */ lack: Lack | null;
  /** Something that it needs to run is missing. Whether what is there is whole, only a repair finds out. */ isBroken: boolean;
}

/** `tables`: where they are, as the person says it. `isEmpty`: they know that there are none, and want to begin anew. The rest is only taken if the settings are lost. */
export interface Answer { tables?: string; isEmpty?: boolean; name: string; port: number }

/** null: nothing of ours, only the app, or a first installation that was cut off, which is simply done again. */
export function lookAt({ place, system }: Pick<Job, 'place' | 'system'>, name: string): Found | null {
  // Somebody deleted the whole folder, or what is ours in it. The system still knows it.
  const isRemembered = (): boolean => { const command = system.registeredAt(name); return command !== null && isSameCommand(command, place.command) && !place.isUntried && place.isOurs; };
  if (!place.isThere && !isRemembered()) return null;
  const [version, settings] = [versionOf(place), place.settingsFound];
  const lack = lackOf(place);
  const asksForTables = settings === null || lack !== null;
  return { version, settings, asksForTables, lack, isBroken: asksForTables || place.current === null || version === null || !hasProgram(place, version) };
}

/** `state.json` says which one ran last. An update that is being taken back leads to the one from before. */
function versionOf(place: Place): string | null {
  const { trial, current, state, outcome } = place;
  const known = [trial?.step === 'back' ? trial.from : null, current, state?.version, outcome?.ok === true ? outcome.to : outcome?.from];
  return known.find((one) => typeof one === 'string' && isVersion(one)) ?? null;
}
function hasProgram(place: Place, version: string): boolean {
  const folder = place.version(version);
  const files = [place.node(version), join(folder, 'server.js'), join(folder, 'manage.js'), place.command];
  return files.every((file) => existsSync(file)) && (existsSync(place.launcher) || !existsSync(join(folder, 'ShareTable.exe')));
}

/** What the settings are to be. Changes nothing. Never guesses a folder: with a wrong one people would see an empty ShareTable and think that their tables are gone. */
export function settingsFor(place: Place, { settings, asksForTables, lack }: Found, { tables, isEmpty = false, name, port }: Answer): Settings {
  if (settings !== null && !asksForTables) {
    if (tables !== undefined && resolve(tables) !== resolve(settings.data)) throw new Error(`The tables are in ${settings.data}, and they stay there. Leave out --data.`);
    return settings;
  }
  if (tables === undefined) {
    if (settings !== null && lack !== null) throw lostTables(settings.data, lack);
    throw new Refusal('tablesUnknown', 'The settings of this ShareTable are missing or damaged, so nobody but you knows where its tables are. Say it with --data');
  }
  needFolderForData(place, tables);
  const data = resolve(tables);
  if (!hasTables(data) && (!isEmpty || hasOtherThings(data))) throw new Refusal('tablesUnknown', `There are no whole tables of a ShareTable in ${data}`);
  // The address that people know, if the last start still says it.
  const known = Number(URL.parse(place.state?.url ?? '')?.port ?? '');
  return { ...(settings ?? { port: known > 0 ? known : port, name }), data };
}

/** Writes down what was lost. */
export function keepRecords(job: Pick<Job, 'place' | 'system' | 'warn'>, settings: Settings, version: string | null): void {
  const { place } = job;
  // Nobody comes here without tables who hasn't said that they want new ones, or never had any.
  if (!hasTables(settings.data) && !isMoving(place) && !canGoBack(place, settings.data)) { makeDataFolder(settings.data, job); place.beginsIn = settings.data; }
  // It belongs to the folder from before. With another one, the wrong folders would change places.
  if (place.swap !== null && !place.swap.before.startsWith(`${settings.data}-before-`)) place.swap = null;
  if (JSON.stringify(place.settingsFound) !== JSON.stringify(settings)) place.settings = settings;
  if (version !== null && place.current === null) place.current = version;
}
