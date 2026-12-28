import { z } from 'zod';
import { idSchema } from '../model/ids.ts';
import { instantSchema, timeZoneSchema } from '../model/dates.ts';
import { strictFilterSchema } from '../model/filters.ts';

const tableId = idSchema('table');
const clock = z.strictObject({ hour: z.int().min(0).max(23), minute: z.int().min(0).max(59) });
const times = z.array(clock).min(1).max(48);

export const scheduleSchema = z.discriminatedUnion('every', [
  z.strictObject({ every: z.literal('minutes'), step: z.int().min(1).max(1440), start: instantSchema }),
  z.strictObject({ every: z.literal('hours'), step: z.int().min(1).max(24), start: instantSchema }),
  z.strictObject({ every: z.literal('days'), step: z.int().min(1).max(31), start: instantSchema, times, timeZone: timeZoneSchema }),
  z.strictObject({
    every: z.literal('weeks'), step: z.int().min(1).max(12), start: instantSchema, times, timeZone: timeZoneSchema,
    /** 0 is Sunday. */ weekdays: z.array(z.int().min(0).max(6)).min(1).max(7),
  }),
  z.strictObject({
    every: z.literal('months'), step: z.int().min(1).max(12), start: instantSchema, times, timeZone: timeZoneSchema,
    /** Negative counts from the end: -1 is the last day. Day 31 is skipped in shorter months. */
    days: z.array(z.int().min(-31).max(31).refine((d) => d !== 0)).min(1).max(31),
  }),
  z.strictObject({ every: z.literal('once'), at: instantSchema }),
]);
export type Schedule = z.infer<typeof scheduleSchema>;

const comments = z.enum(['topLevel', 'replies', 'all']);
export const triggerSchema = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('recordCreated'), tableId }),
  z.strictObject({ type: z.literal('recordUpdated'), tableId, viewId: idSchema('view').nullable(), fieldIds: z.union([z.literal('all'), z.array(idSchema('field')).min(1).max(500)]) }),
  z.strictObject({ type: z.literal('recordMatches'), tableId, filter: strictFilterSchema }),
  z.strictObject({ type: z.literal('recordEntersView'), tableId, viewId: idSchema('view') }),
  z.strictObject({ type: z.literal('cellChanged'), tableId, fieldId: idSchema('field'), from: strictFilterSchema.nullable(), to: strictFilterSchema.nullable() }),
  z.strictObject({ type: z.literal('formSubmitted'), tableId, formId: z.union([idSchema('view'), idSchema('page')]) }),
  z.strictObject({ type: z.literal('buttonClicked'), tableId }),
  z.strictObject({ type: z.literal('schedule'), schedule: scheduleSchema, missed: z.enum(['runOnceLate', 'skip']) }),
  z.strictObject({ type: z.literal('commentCreated'), tableId, scope: comments }),
  z.strictObject({ type: z.literal('reactionAdded'), tableId, scope: comments, emoji: z.string().max(40).nullable() }),
]);
export type Trigger = z.infer<typeof triggerSchema>;
export type TriggerType = Trigger['type'];
