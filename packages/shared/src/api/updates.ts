import { z } from 'zod';

/** In this order in `CHANGELOG.md`, and on the page. */
export const NEWS_KINDS = ['new', 'changed', 'fixed', 'security'] as const;
export type NewsKind = (typeof NEWS_KINDS)[number];
export interface NewsSection { kind: NewsKind; lines: { /** With the marks of formatted text. */ text: string; /** The step of the database that it brings. */ step: number | null }[] }
/** `version` and `date` null: not released yet. Only a server that runs from the source has one. */
export interface NewsVersion { version: string | null; date: string | null; sections: NewsSection[] }
/** `installed` null: the server runs from the source. */
export interface NewsAnswer { installed: string | null; versions: NewsVersion[]; /** Nobody has translated some of the lines yet. */ isPartlyEnglish: boolean }

/** The version that runs, for the dot at "What's new". */
export interface InstalledVersion {
  /** null: from the source. */ version: string | null;
  /** The account is older than this version, so the person knows an earlier one. */ isUpdate: boolean;
  /** Where an error report goes that the person sends by their own mail. null: nowhere, or an admin doesn't want the button. */ reportsTo: string | null;
}

/** A released version that is newer than the one that runs. What the page of the project says about it is written by others: `text` is shown as text, and leads nowhere but to that page. */
export interface NewerVersion {
  version: string; date: string | null; /** Repairs something that others could abuse. */ isSecurity: boolean; /** Only repairs, for the line that runs: 0.3.1 for 0.3.0. */ isRepair: boolean;
  text: string; /** Its page. */ address: string;
}
/**
 * Why a version was not installed. `notLoaded`: the download failed. `notSigned`: it isn't from whoever makes this program, or was changed on the way.
 * `notForThisSystem`: the release has nothing for it. `notTaken`: it didn't run here, or the program that keeps the server running didn't want it.
 */
export type InstallTrouble = 'notLoaded' | 'notSigned' | 'notForThisSystem' | 'notTaken';
/** Installing by a click (decision 040). In all cases of `failed` the version from before runs on with the same data. */
export interface InstallState {
  doing: { version: string; /** `installing`: the server stops in a moment. */ step: 'loading' | 'installing'; /** Of the download, 0 to 1. */ part: number } | null;
  failed: { version: string; trouble: InstallTrouble; /** In English, for whoever looks into it. */ said: string } | null;
}
export const installUpdateSchema = z.strictObject({ version: z.string().regex(/^\d{1,5}\.\d{1,5}\.\d{1,5}$/) });

/** Looking for newer versions. `isPossible` false: this copy doesn't say where the project lies, so nobody is ever asked. */
export type UpdatesAnswer = { isPossible: false } | {
  isPossible: true; /** Setting `askForUpdates`. */ isOn: boolean;
  installed: string; /** The page of the project. Links in `NewerVersion.text` count only below it. */ project: string;
  /** The last look that worked. */ lookedAt: string | null; /** The last one didn't work. */ isFailed: boolean;
  /** The newest first. Empty while it is off. */ newer: NewerVersion[]; /** null: this copy can't install one by itself, for example in a container or from the source. */ install: InstallState | null;
};

/** What the server remembers of its last look, whatever comes out of it. */
export const keptReleasesSchema = z.object({
  project: z.string(), triedAt: z.string(), lookedAt: z.string().nullable(),
  releases: z.array(z.object({ version: z.string(), date: z.string().nullable(), text: z.string() })),
});
export type KeptReleases = z.infer<typeof keptReleasesSchema>;
