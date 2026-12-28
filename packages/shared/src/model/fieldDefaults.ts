import { z } from 'zod';

/**
 * What a new record has in a field if nothing is said about that field when it is made. `value`: as the API takes values, stored as a cell is.
 * `now`: the day or the moment the record is made. `maker`: whoever makes it, or nobody if no person does.
 * It isn't part of `Field`, because a field goes to many places that must not tell it.
 */
export const fieldDefaultSchema = z.discriminatedUnion('is', [
  z.strictObject({ is: z.literal('value'), value: z.unknown() }),
  z.strictObject({ is: z.literal('now') }),
  z.strictObject({ is: z.literal('maker') }),
]);
export type FieldDefault = z.infer<typeof fieldDefaultSchema>;
