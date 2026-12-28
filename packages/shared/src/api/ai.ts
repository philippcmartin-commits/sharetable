import { z } from 'zod';
import type { Id } from '../model/ids.ts';
import { revisionSchema } from '../model/revision.ts';
import type { NamedUser } from './comments.ts';
import type { TokenView } from './accounts.ts';

/**
 * Programs with an AI use this server through `AI_PATH` with an API token (decision 019). What such a call may do is what the token may do,
 * less the groups that are switched off here.
 */
export const AI_PATH = '/mcp';
export const AI_GROUPS = ['read', 'records', 'structure', 'automations', 'publishing', 'scripts'] as const;
export type AiGroup = (typeof AI_GROUPS)[number];

const AI_INSTRUCTIONS_MAX = 10_000;
const instructions = z.string().max(AI_INSTRUCTIONS_MAX);
const groups = z.strictObject({
  /** Bases, records, comments, views, pages. */ read: z.boolean(),
  /** Create, change, delete and restore records, write comments. */ records: z.boolean(),
  /** Tables, fields, views, forms, drafts of pages. */ structure: z.boolean(),
  /** Read automations and their runs, build drafts. */ automations: z.boolean(),
  /** Publish pages and automations, switch automations on and off. */ publishing: z.boolean(),
  /** Scripts in automations, in addition to `automations` and only with a token that may write them. */ scripts: z.boolean(),
});
export const aiSettingsSchema = z.strictObject({ isOn: z.boolean(), groups, /** Every connected AI gets them. */ instructions });
export type AiSettings = z.infer<typeof aiSettingsSchema>;
/** What a change leaves out stays as it is. Instructions are written as a whole, so they have a revision. */
export const aiSettingsChangesSchema = z.strictObject({
  isOn: z.boolean().optional(), groups: groups.partial().optional(), instructions: instructions.optional(),
  /** Of the instructions that were seen. Others now: `conflict`, and nothing changes. */ ifRevision: revisionSchema.optional(),
});
export const DEFAULT_AI_SETTINGS: AiSettings = {
  isOn: false, groups: { read: true, records: true, structure: true, automations: true, publishing: false, scripts: false }, instructions: '',
};
export const baseInstructionsSchema = z.strictObject({ text: instructions, /** As above. */ ifRevision: revisionSchema.optional() });

/** Use of one token by a program with an AI. It is kept for this many days. */
export const AI_USE_DAYS = 30;
export interface AiUse { /** As the program calls itself, so it can be anything. null: it didn't say. */ program: string | null; lastAt: string; /** In the last 30 days. */ calls: number }
export interface AiConnection extends AiUse { tokenId: Id<'token'>; tokenName: string; /** false: the token has been removed since. */ isThere: boolean; owner: NamedUser;
  /** What it was made for. Names only of what the reader may open. null: it is gone. */ reach: (Pick<TokenView, 'tables' | 'canWrite' | 'canWriteScripts'> & { bases: { id: Id<'base'>; name: string | null }[] }) | null;
}
export interface AiSettingsAnswer extends AiSettings { /** Of the instructions. Send it back as `ifRevision`. */ revision: string; /** All there are, also those of groups that are off. */ tools: { name: string; group: AiGroup }[] }
