import type { Database } from '../../db/open.ts';
import { inTransaction } from '../../db/open.ts';

/** A text that was encrypted with the key of this installation, to recognise the key again. null: there is none yet. */
export const keyCheck = (db: Database): string | null => (db.prepare('SELECT sealed FROM key_check').get()?.['sealed'] ?? null) as string | null;
export function setKeyCheck(db: Database, sealed: string): void { inTransaction(db, () => { db.prepare('INSERT INTO key_check (id, sealed) VALUES (1, ?)').run(sealed); }); }
