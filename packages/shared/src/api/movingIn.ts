import { z } from 'zod';
import { ENCODINGS } from '../csv/decode.ts';
import type { Encoding } from '../csv/decode.ts';
import { IMPORT_TYPES } from '../csv/guessTypes.ts';
import type { ImportType } from '../csv/guessTypes.ts';
import { SEPARATORS } from '../csv/separator.ts';
import type { Separator } from '../csv/separator.ts';
import { timeZoneSchema } from '../model/dates.ts';
import type { Id } from '../model/ids.ts';
import { nameSchema } from '../model/names.ts';
import { IMPORT_LIMITS } from '../moving/importLimits.ts';
import type { LeftOut } from '../moving/leftOut.ts';
import type { Counted } from '../moving/parcel.ts';
import { phrase } from '../language/speech.ts';

const name = nameSchema(255);
const file = z.int().min(1);
const column = z.int().min(0).max(IMPORT_LIMITS.columns - 1);

/** How a CSV file is read, if the guess was wrong. What is left out stays as it is. */
export const changeImportFileSchema = z.strictObject({ encoding: z.enum(ENCODINGS).optional(), separator: z.enum(SEPARATORS).optional(), hasHeader: z.boolean().optional() });
export type ImportFileChange = z.infer<typeof changeImportFileSchema>;

const importColumnSchema = z.strictObject({
  /** Which column of the file, counted from 0. */ source: column, name, type: z.enum(IMPORT_TYPES),
  /** Digits after the point that are shown, for a number. If a value has more, as many as that one, up to 8. */ precision: z.int().min(0).max(8).default(0),
  /** How the file writes its numbers and days. */ decimal: z.enum(['.', ',']).default('.'), dayFirst: z.boolean().default(true),
  /** Another file: the column becomes a link to the records of that table with these names. */ linkTo: file.nullable().default(null),
});
const importTableSchema = z.strictObject({
  file, name, /** Columns that aren't here stay behind. The first one names the records. */ columns: z.array(importColumnSchema).min(1).max(IMPORT_LIMITS.columns)
    .refine((columns) => new Set(columns.map(({ source }) => source)).size === columns.length, phrase('A column can only be taken once')),
});
export type ImportTable = z.infer<typeof importTableSchema>;
/** Without `tables` every CSV file is taken as it was guessed, without links, and what only a person can say stays text. A parcel has its own tables. */
export const startImportSchema = z.strictObject({
  /** Of the new base. Without it: as in the parcel, or as the first file. */ name: name.optional(),
  /** For times without a zone in CSV files. */ timeZone: timeZoneSchema.optional(),
  tables: z.array(importTableSchema).min(1).max(IMPORT_LIMITS.files).refine((tables) => new Set(tables.map((table) => table.file)).size === tables.length, phrase('A file can only be taken once')).optional(),
  /** Whether people in a parcel are matched with the accounts here by their address. Otherwise all of them stay as names. */ matchPeople: z.boolean().default(true),
});
export type StartImport = z.infer<typeof startImportSchema>;
/** `withFiles`: without them the ZIP file stays small, and the parcel names files that are not in it. */
export const packBaseSchema = z.strictObject({ withFiles: z.boolean().default(true) });

export interface CsvColumn {
  source: number; name: string; /** Guessed from all values. */ type: ImportType; precision: number; decimal: '.' | ','; dayFirst: boolean;
  /** There are days like 01/02/2026, and nothing says which part is the day. Ask the person. */ isDayUnclear: boolean; /** No row has a value. */ isEmpty: boolean;
  /** A number like "52.520", and nothing in the column says what its sign means. Ask the person. `others`: the sign before decimals in the other columns, if they agree. */
  openNumber: { example: string; others: '.' | ',' | null } | null;
}
export interface CsvFile {
  kind: 'csv'; file: number; filename: string; size: number; /** A name for the table. */ table: string;
  encoding: Encoding; separator: Separator; hasHeader: boolean; /** Without the header. */ rows: number; columns: CsvColumn[];
  /** The first rows as they are in the file, long texts cut. */ preview: string[][];
  /** What looks wrong with the file, in sentences for the person. */ notes: string[];
}
export interface ParcelFileView {
  kind: 'parcel'; file: number; filename: string; size: number; name: string; from: { program: string; readAt: string };
  counts: Partial<Record<Counted | 'people', number>>; tables: { name: string; fields: number; views: number; records: number }[];
  /** What the program that wrote it says it couldn't bring along. The first ones without their original; all of them are in the report of the new base. */ left: Omit<LeftOut, 'original'>[]; leftCount: number;
}
/** The values of a column are the names of another table's records. Offered only; `linkTo` says yes. */
export interface OfferedLink { file: number; column: number; toFile: number; /** Different values, and how many of them are such a name. */ values: number; found: number }
export interface ImportView { id: Id<'import'>; files: (CsvFile | ParcelFileView)[]; links: OfferedLink[]; /** Until then it waits to be started. */ expiresAt: string }
