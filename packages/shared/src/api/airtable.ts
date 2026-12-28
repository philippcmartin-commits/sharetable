import { z } from 'zod';
import { timeZoneSchema } from '../model/dates.ts';
import { nameSchema } from '../model/names.ts';
import type { LeftOut } from '../moving/leftOut.ts';
import { phrase } from '../language/speech.ts';

/** A key that somebody made in Airtable. It comes with each request and is never kept or sent back. */
const token = z.string().trim().regex(/^[A-Za-z0-9._-]{10,200}$/, phrase('This is not a token of Airtable'));
const baseId = z.string().regex(/^app[A-Za-z0-9]{14}$/, phrase('This is not a base of Airtable'));
export const listAirtableBasesSchema = z.strictObject({ token });
/** `timeZone`: of the new base. What Airtable shows in the zone of each person is worked out in this one. */
export const lookAtAirtableSchema = z.strictObject({ token, baseId, timeZone: timeZoneSchema });
/** Without a name the new base has the old one. `comments`: takes one request for each record that has some. */
export const importAirtableSchema = z.strictObject({ token, baseId, timeZone: timeZoneSchema, name: nameSchema(255).optional(), comments: z.boolean() });

export interface AirtableBases { bases: { id: string; name: string }[] }
/** What would come along and what wouldn't, before a single record is read. */
export interface AirtableLook {
  base: { id: string; name: string };
  tables: { name: string; fields: number; views: number }[];
  /** null: Airtable doesn't give them to this token. */ automations: number | null;
  /** What the token may read. null: Airtable doesn't say. */ mayRead: { records: boolean | null; comments: boolean | null };
  /** How fast it goes. How many records there are, Airtable only says while they are read. */ recordsPerSecond: number;
  /** Records with comments, if those are wanted. */ commentedPerSecond: number;
  left: LeftOut[]; /** Kinds of things beyond the limit of the list. */ more: number;
}
