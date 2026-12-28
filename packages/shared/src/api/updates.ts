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
/** Looking for newer versions. `isPossible` false: this copy doesn't say where the project lies, so nobody is ever asked. */
export type UpdatesAnswer = { isPossible: false } | {
  isPossible: true; /** Setting `askForUpdates`. */ isOn: boolean;
  installed: string; /** The page of the project. Links in `NewerVersion.text` count only below it. */ project: string;
  /** The last look that worked. */ lookedAt: string | null; /** The last one didn't work. */ isFailed: boolean;
  /** The newest first. Empty while it is off. */ newer: NewerVersion[];
};

/** What the server remembers of its last look, whatever comes out of it. */
export const keptReleasesSchema = z.object({
  project: z.string(), triedAt: z.string(), lookedAt: z.string().nullable(),
  releases: z.array(z.object({ version: z.string(), date: z.string().nullable(), text: z.string() })),
});
export type KeptReleases = z.infer<typeof keptReleasesSchema>;
