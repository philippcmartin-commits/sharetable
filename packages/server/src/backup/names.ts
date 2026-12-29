import { createHash, randomBytes } from 'node:crypto';
import { BACKUP_FILE_NAME, timeOfCopy } from '@toastable/shared';

/*
 * What lies in a folder that somebody has chosen:
 *   toastable-<installation>/  copies/<time>-<random>/  list, database, key
 *                               files/<two signs>/       every file once, shared by all copies
 * Only what has one of these names is ever changed or removed. Nothing here says what a file is or was called.
 */
export const placeOfInstallation = (name: string): string => `toastable-${name}`;
/** What it was called before 0.6.0. Whoever has one goes on in it. */ export const formerPlaceOf = (name: string): string => `sharetable-${name}`;
const INSTALLATION = /^(?:toastable|sharetable)-([a-f0-9]{16})$/;
export const installationOf = (folder: string): string | null => INSTALLATION.exec(folder)?.[1] ?? null;
export const [COPIES, FILES, LOCK, NOTE] = ['copies', 'files', 'lock', 'READ ME.txt'] as const;
export const [LIST, DATABASE, KEY] = ['list', 'database', 'key'] as const;
/** What a copy consists of. */ export const PARTS = [LIST, DATABASE, KEY] as const;

/** Still being written, or being removed. */ export const [UNFINISHED, LEAVING] = ['.part', '.gone'] as const;
/** It has changed since it was written. It stays as long as a copy names it, because part of it may still be of use. */ export const DAMAGED = '.damaged';

export const newCopyName = (at: string): string => `${at.slice(0, 19).replaceAll(':', '-')}Z-${randomBytes(4).toString('hex')}`;
export const isCopyName = (name: string): boolean => timeOfCopy(name) !== null;
export const isRestOfCopy = (name: string): boolean => name.endsWith(UNFINISHED) ? isCopyName(name.slice(0, -UNFINISHED.length)) : name.endsWith(LEAVING) && isCopyName(name.slice(0, -LEAVING.length));

export const isFileName = (name: string): boolean => BACKUP_FILE_NAME.test(name);
/** `place`: where it is in the data folder. The random end keeps every version apart, so nothing that a copy needs is ever written over. */
export const newFileName = (place: string, isBoxed: boolean): string => `${stemOf(place)}-${randomBytes(4).toString('hex')}${isBoxed ? '.box' : ''}`;
/** The same for every version of one file. */
export const stemOf = (place: string): string => createHash('sha256').update(place).digest('hex');
export const stemIn = (name: string): string => name.slice(0, 64);

/** Spreads work over days: what has this name has its turn every `days` days. */
export const isItsDay = (name: string, day: number, days: number): boolean => Number.parseInt(/-([a-f0-9]{8})(?:\.box)?$/.exec(name)?.[1] ?? '0', 16) % days === day % days;
