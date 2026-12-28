import { z } from 'zod';

import { phrase } from '../language/speech.ts';
/** Control characters and halves of a sign. Nobody sees them, and the database takes two names that differ only there for the same. */
const INVISIBLE = /[\p{Cc}\p{Cs}]/u;
/** What people call a table, a field, a view, a group and so on. */
export const nameSchema = (longest: number) => z.string().trim().min(1).max(longest).refine((name) => !INVISIBLE.test(name), phrase('This name contains a character that cannot be shown'));
