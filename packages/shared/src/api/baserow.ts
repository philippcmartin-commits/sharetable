import { z } from 'zod';
import { timeZoneSchema } from '../model/dates.ts';
import { nameSchema } from '../model/names.ts';
import type { LeftOut } from '../moving/leftOut.ts';
import { phrase } from '../language/speech.ts';

/* Tokens and passwords come with each request and are kept for as long as it works, in memory. No message here repeats what was sent. */
const server = {
  /** Of the server, like "https://baserow.example.com". What comes after the host is ignored. */ address: z.string().trim().min(1).max(500),
  /** A database token reads tables, fields and rows. Signing in also reads views, names of databases and the addresses of people. */
  login: z.discriminatedUnion('kind', [
    z.strictObject({ kind: z.literal('token'), token: z.string().trim().min(1).max(500).regex(/^[\x21-\x7e]+$/, phrase('This is not a token')) }),
    z.strictObject({ kind: z.literal('password'), email: z.string().trim().min(1).max(500), password: z.string().min(1).max(1000) }),
  ]),
};
const databaseId = z.int().min(0);
/** Without a database it only answers which there are. */
export const lookAtBaserowSchema = z.strictObject({ ...server, databaseId: databaseId.optional() });
export const startBaserowSchema = z.strictObject({
  ...server, databaseId,
  /** Of the new base. Without it: as in Baserow. */ name: nameSchema(255).optional(), /** Of the new base. */ timeZone: timeZoneSchema.optional(),
  /** Whether people are matched with the accounts here by their address. */ matchPeople: z.boolean().default(true),
  /** Other servers that files may be fetched from, out of those that the look named. */
  fileHosts: z.array(z.string().max(255).regex(/^(?!\*)[A-Za-z0-9.-]+(:\d{1,5})?$|^\[[0-9A-Fa-f:.]+\](:\d{1,5})?$/, phrase('This is not the name of a server'))).max(20).default([]),
});

export interface BaserowLook {
  databases: { id: number; name: string; /** null: a token doesn't say. */ workspace: string | null; tables: number }[];
  /** Of the one that was asked for. null: none, or it isn't there. */
  database: {
    id: number; name: string; tables: { name: string; /** That come along. */ fields: number; records: number }[];
    /** Servers other than Baserow itself that hold files, as far as the first rows show. The person has to agree to them. */ fileHosts: string[];
    /** What will be missing or changed: the first ones. All are in the report of the new base. */ left: Omit<LeftOut, 'original'>[]; leftCount: number;
  } | null;
}
