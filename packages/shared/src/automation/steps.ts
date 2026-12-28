import { z } from 'zod';
import { idSchema } from '../model/ids.ts';
import { timeZoneSchema } from '../model/dates.ts';
import { checked, groupOf, operandSchema } from '../model/filters.ts';
import type { Group } from '../model/filterGroups.ts';
import type { Operand } from '../model/filters.ts';
import { OPERATORS } from '../model/operators.ts';
import type { Operator } from '../model/operators.ts';
import { phrase } from '../language/speech.ts';
import { expressionSchema } from './expressions.ts';
import type { Expression } from './expressions.ts';

/** A right side from an earlier step. The zone says which day is meant when the other side is a date. With null in a branch, the base's zone applies. */
interface FromStep { expr: Expression; timeZone: string | null }
const right = z.union([z.strictObject({ expr: expressionSchema, timeZone: timeZoneSchema.nullable() }), operandSchema]).optional();

/** Like a filter, but the left side can be any value. */
export interface StepCondition { left: Expression; operator: Operator; value?: Operand | FromStep | undefined }
export type StepConditionGroup = Group<StepCondition>;
const stepConditions = checked(groupOf<StepCondition>(
  z.strictObject({ left: expressionSchema, operator: z.enum(OPERATORS), value: right })), { actor: false, empty: false });

/** For "find records": the left side is a field. */
interface FindCondition { fieldId: `fld${string}`; operator: Operator; value?: Operand | FromStep | undefined }
export type FindGroup = Group<FindCondition>;
const findConditions = checked(groupOf<FindCondition>(
  z.strictObject({ fieldId: idSchema('field'), operator: z.enum(OPERATORS), value: right })), { actor: false, empty: true });

const head = { id: idSchema('step'), description: z.string().max(2000).default('') };
const tableId = idSchema('table');
/** `add` keeps what is in a link or multiple-choice field and adds to it, so two runs can't overwrite each other. */
export type FieldWrite = Expression | { add: Expression };
/** Only the named fields are written. A `value` of null clears the field. */
const fields = z.record(idSchema('field'), z.union([expressionSchema, z.strictObject({ add: expressionSchema })]));

const createRecord = z.strictObject({
  ...head, type: z.literal('createRecord'), tableId, fields,
  /** When set, search and creation are one transaction, and a record with the same values in these fields is not created twice. */
  uniqueBy: z.array(idSchema('field')).max(5).default([]),
  /** What is written into that existing record: only the `add` fields, all fields, or nothing. */
  whenExists: z.enum(['addOnly', 'update', 'keep']).default('addOnly'),
}).refine((step) => step.uniqueBy.every((id) => { const write = step.fields[id]; return write !== undefined && !('add' in write); }),
  phrase('Every field of the unique key needs a value, and not one that adds') as string);
const updateRecord = z.strictObject({ ...head, type: z.literal('updateRecord'), tableId, recordId: expressionSchema, fields });
const deleteRecord = z.strictObject({ ...head, type: z.literal('deleteRecord'), tableId, recordId: expressionSchema });
const findRecords = z.strictObject({
  ...head, type: z.literal('findRecords'), tableId, limit: z.int().min(1).max(1000).default(1000),
  by: z.discriminatedUnion('kind', [
    z.strictObject({ kind: z.literal('conditions'), filter: findConditions }),
    z.strictObject({ kind: z.literal('view'), viewId: idSchema('view') }),
  ]),
});
const sortList = z.strictObject({
  ...head, type: z.literal('sortList'), list: expressionSchema,
  by: z.array(z.strictObject({ path: z.array(z.string().max(255)).min(1).max(5), direction: z.enum(['asc', 'desc']) })).min(1).max(10),
});
const runScript = z.strictObject({
  ...head, type: z.literal('runScript'), code: z.string().max(500_000),
  inputs: z.record(z.string().regex(/^[A-Za-z_$][\w$]*$/), expressionSchema), secretNames: z.array(z.string().max(100)).max(50).default([]),
  /** What later steps can choose. Others the script sets are kept in the history only. A value of another type fails the step. */
  outputs: z.array(z.strictObject({ name: z.string().min(1).max(255), type: z.enum(['string', 'number', 'boolean', 'list', 'object']) })).max(100).default([]),
});

/**
 * Goes to whatever addresses it says, so building one needs a right of its own (decision 029). `subject` and `text`: what the builder typed can have
 * the marks of a comment, and every value from a step stays plain text. `to` and `cc`: a value is one address or one person, or a list of them.
 */
const sendEmail = z.strictObject({
  ...head, type: z.literal('sendEmail'), to: expressionSchema, cc: expressionSchema.nullable().default(null), replyTo: expressionSchema.nullable().default(null),
  subject: expressionSchema, text: expressionSchema,
});
/** In the app, and by email for whoever has chosen that. Only people who can open the base are told, and each sees only the values that they can see there. */
const notify = z.strictObject({
  ...head, type: z.literal('notify'), userIds: z.array(idSchema('user')).max(200).default([]), groupIds: z.array(idSchema('group')).max(50).default([]),
  /** People from a field or a step. */ people: expressionSchema.nullable().default(null), text: expressionSchema,
  /** The record that it leads to. */ recordId: expressionSchema.nullable().default(null),
}).refine(({ userIds, groupIds, people }) => people !== null || userIds.length + groupIds.length > 0, { message: phrase('Choose who is told') as string, path: ['people'] });

export type SimpleStep = z.infer<typeof createRecord | typeof updateRecord | typeof deleteRecord | typeof findRecords | typeof sortList | typeof runScript | typeof sendEmail | typeof notify>;
export interface Branch { name: string; description: string; when: StepConditionGroup | null; steps: Step[] }
export type Step = SimpleStep
  | { id: `stp${string}`; description: string; type: 'conditional'; branches: Branch[] }
  | { id: `stp${string}`; description: string; type: 'repeat'; items: Expression; steps: Step[] };

export const stepSchema: z.ZodType<Step> = z.lazy(() => z.discriminatedUnion('type', [
  createRecord, updateRecord, deleteRecord, findRecords, sortList, runScript, sendEmail, notify,
  z.strictObject({
    ...head, type: z.literal('conditional'),
    branches: z.array(z.strictObject({
      name: z.string().max(200).default(''), description: z.string().max(2000).default(''),
      when: stepConditions.nullable(), steps: z.array(stepSchema).max(100),
    })).min(1).max(50),
  }),
  z.strictObject({ ...head, type: z.literal('repeat'), items: expressionSchema, steps: z.array(stepSchema).max(100) }),
]));
