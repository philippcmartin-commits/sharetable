import { z } from 'zod';
import { idSchema } from '../model/ids.ts';
import { FUNCTIONS } from './functions.ts';
import type { FunctionName } from './functions.ts';

/** "trigger" or the ID of an earlier step. */
const sourceSchema = z.union([z.literal('trigger'), idSchema('step')]);
const path = z.array(z.string().max(255)).max(10);

/**
 * How a setting gets its value. Anything outside `text` and `call` keeps its type;
 * `text` joins its parts to a string, lists with ", ". Link fields accept that form ("recA, recB").
 */
export type Expression =
  | { k: 'value'; value: string | number | boolean | null | string[] }
  | { k: 'ref'; from: z.infer<typeof sourceSchema>; path: string[] }
  /** The current element of the surrounding repeating group. */
  | { k: 'item'; loop: `stp${string}`; path: string[] }
  | { k: 'text'; parts: Expression[] }
  | { k: 'call'; fn: FunctionName; args: Expression[] };

export const expressionSchema: z.ZodType<Expression> = z.lazy(() => z.discriminatedUnion('k', [
  z.strictObject({ k: z.literal('value'), value: z.union([z.string().max(100_000), z.number(), z.boolean(), z.null(), z.array(z.string().max(255)).max(1000)]) }),
  z.strictObject({ k: z.literal('ref'), from: sourceSchema, path }),
  z.strictObject({ k: z.literal('item'), loop: idSchema('step'), path }),
  z.strictObject({ k: z.literal('text'), parts: z.array(expressionSchema).max(200) }),
  z.strictObject({ k: z.literal('call'), fn: z.enum(FUNCTIONS), args: z.array(expressionSchema).max(10) }),
]));
