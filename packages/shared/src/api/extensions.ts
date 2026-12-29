import { z } from 'zod';
import type { ExtensionFiles } from '../extensions/fileLimits.ts';
import { extensionFilesSchema } from '../extensions/files.ts';
import type { ExtensionManifest } from '../extensions/manifest.ts';
import { extensionUseSchema } from '../model/extensionPlaces.ts';
import type { ExtensionUse } from '../model/extensionPlaces.ts';
import { idSchema } from '../model/ids.ts';
import type { Id } from '../model/ids.ts';
import { nameSchema } from '../model/names.ts';
import { revisionSchema } from '../model/revision.ts';
import type { NamedUser } from './comments.ts';
import type { PageProblem } from './pages.ts';
import { phrase } from '../language/speech.ts';

const name = nameSchema(255);
const description = z.string().max(5000);
export const createExtensionSchema = z.strictObject({ name, description: description.default('') });
/** `files`: all of them, always with the revision that was seen. */
export const updateExtensionSchema = z.strictObject({ name: name.optional(), description: description.optional(), files: extensionFilesSchema.optional(), ifRevision: revisionSchema.optional() })
  .refine(({ files, ifRevision }) => files === undefined || ifRevision !== undefined, { error: phrase('Say which revision the files build on'), path: ['ifRevision'] });
export const publishExtensionSchema = z.strictObject({ ifRevision: revisionSchema, /** What is new, for those who use it. */ note: z.string().max(2000).default('') });
/** An extension as a file, for another workspace or another installation. */
export const extensionFileSchema = z.strictObject({ format: z.enum(['toastable-extension', /** Until 0.6.0. */ 'sharetable-extension']), version: z.literal(1), name, description: description.default(''), files: extensionFilesSchema });
export type SavedExtension = z.infer<typeof extensionFileSchema>;

export const createExtensionPlaceSchema = z.strictObject({ name, use: extensionUseSchema });
export const updateExtensionPlaceSchema = z.strictObject({
  name: name.optional(), use: extensionUseSchema.optional(), /** null: to the end. */ before: idSchema('extensionPlace').nullable().optional(), ifRevision: revisionSchema.optional(),
});

/** For whoever writes extensions in the workspace, and nobody else. */
export interface ExtensionSummary {
  id: Id<'extension'>; name: string; description: string; /** null: never published, so nobody can use it. */ newest: number | null; /** The draft is not what was published last. */ hasChanges: boolean;
  changedAt: string; changedBy: NamedUser | null;
}
export interface ExtensionList { extensions: ExtensionSummary[]; trash: { id: Id<'extension'>; name: string; deletedAt: string }[] }
/** `usedIn`: on how many pages and in how many bases, also those that this person can't open. */
export interface ExtensionDraft extends ExtensionSummary { files: ExtensionFiles; revision: string; usedIn: number }
export interface ExtensionVersionSummary { version: number; note: string; publishedAt: string; publishedBy: NamedUser | null }
export interface ExtensionVersionFiles extends ExtensionVersionSummary { files: ExtensionFiles }
export interface CodeProblem { file: string; line: number; text: string }
export type ExtensionPreview = { ok: true; code: string; css: string; manifest: ExtensionManifest } | { ok: false; problems: CodeProblem[] };

/** For whoever builds in a base of the workspace: what is published there. Nothing about who wrote it, and no files. */
export interface UsableExtension { id: Id<'extension'>; name: string; description: string; newest: number; /** Of the newest version. */ manifest: ExtensionManifest }
export interface UsableVersions { id: Id<'extension'>; name: string; versions: { version: number; note: string; publishedAt: string; manifest: ExtensionManifest }[] }

/** What stands behind a page or a place at this moment. `newest`: only for builders. */
export interface UsedExtension { name: string; version: number; newest?: number }
/** What the frame gets. Always a published version. Readers get it too, so the description in `manifest` is empty here. */
export interface ExtensionCode { name: string; version: number; code: string; css: string; manifest: ExtensionManifest }

/** In `BaseDescription`, in their order. `version`: null as long as none is chosen or it is gone. */
export interface ExtensionPlaceSummary { id: Id<'extensionPlace'>; name: string; version: number | null; revision: string }
export interface ExtensionPlaceView {
  id: Id<'extensionPlace'>; baseId: Id<'base'>; name: string;
  /** Without tables, fields and conditions that this person can't see. For builders everything is there, except for values of conditions on such fields. */ use: ExtensionUse;
  /** null: none is chosen, or it is gone. */ extension: UsedExtension | null;
  /** For readers one sentence, for builders what and where. */ problems: PageProblem[];
  /** Only for builders. `hints`: it works, but the extension asks for more than it got here. */ building?: { revision: string; hints: PageProblem[] };
}
