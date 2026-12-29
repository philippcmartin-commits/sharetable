import { z } from 'zod';
import type { ReadAttachment } from '../model/cells.ts';
import type { Id } from '../model/ids.ts';
import { idSchema } from '../model/ids.ts';
import { nameSchema } from '../model/names.ts';
import type { FormConfig } from '../model/forms.ts';
import type { ShownLook } from '../model/lookPictures.ts';
import type { Field } from '../model/fields.ts';
import type { NamedUser } from './comments.ts';
import { phrase } from '../language/speech.ts';

/** Values by the ID of the field, as the API takes them. The server decides anew which questions were asked, and leaves out answers to the others. */
const values = z.record(idSchema('field'), z.unknown()).refine((all) => Object.keys(all).length <= 500, phrase('At most 500 answers'));
/** The same key again within a day: the same answer, and no second record. */
const key = z.string().min(16).max(64);
export const submitFormSchema = z.strictObject({ values, key });
/** "1": the page as it is being built. Only to look at: a draft is never sent. */
export const formDraftSchema = z.strictObject({ draft: z.literal('1').optional() });
const search = z.string().trim().min(2).max(100);
/** For people of the base and of a page. By link it is `formChoicesSchema`. */
export const searchChoicesSchema = z.strictObject({ fieldId: idSchema('field'), search });

const until = z.iso.datetime().nullable();
export const createFormLinkSchema = z.strictObject({ name: nameSchema(255), /** null: always. */ expiresAt: until.default(null), /** Closes after that many answers. */ mostAnswers: z.int().min(1).max(1_000_000).nullable().default(null) });
export const updateFormLinkSchema = z.strictObject({
  name: nameSchema(255).optional(), expiresAt: until.optional(), mostAnswers: z.int().min(1).max(1_000_000).nullable().optional(), isOn: z.boolean().optional(),
  /** The link shows the form as it is now, instead of the copy from before. */ publishAgain: z.literal(true).optional(),
});

/** The secret from the address after "#". It is in the body, so it never stands in a log. */
const secret = z.string().min(20).max(100);
/** By link. `trap`: a field that no person sees. `startedAt` comes from the answer to opening the form; it is signed. What is sent too quickly, or with the trap filled in, gets the same answer as everything else, and nothing is saved. */
export const lookFormSchema = z.strictObject({ secret });
export const sendFormSchema = z.strictObject({ secret, values, key, startedAt: z.string().max(200), trap: z.string().max(1000).default('') });
export const formChoicesSchema = z.strictObject({ secret, fieldId: idSchema('field'), search, /** For `showIf` nothing: the filter of the choices is fixed. */ startedAt: z.string().max(200) });

/** Where a link field leads to is nothing that a form tells. */
export type QuestionField = { [T in Field['type']]: { id: Id<'field'>; name: string; type: T; options: T extends 'link' ? { single: boolean } : Extract<Field, { type: T }>['options'] } }[Field['type']];
/**
 * A question as whoever fills in the form gets it. `showIf` only has conditions on questions in this answer: what depends on anything else is worked out already.
 * `defaultValue` is only a suggestion: what is not sent counts as empty. A link or a person in it comes as `{ id, name }`.
 */
export type FormQuestion = Omit<FormConfig['fields'][number], 'asked' | 'linkChoices' | 'linkShows'> & { field: QuestionField; /** Link fields: there are records to choose from. */ hasChoices: boolean };
/** For people of the base, on a page and by link. It says nothing about fields that are not asked or not in the form. */
export interface FormView extends Pick<FormConfig, 'title' | 'intro' | 'thanks' | 'sendLabel' | 'again' | 'mayPrefill'> {
  look?: ShownLook; questions: FormQuestion[]; timeZone: string; /** Largest file, and how many for one answer. 0: no files. */ files: { mostBytes: number; most: number };
}
/** `waitSeconds`: what is sent sooner counts as a robot's. A person who is quick has to wait that long, or the answer would be lost without a word. */
export interface OpenForm extends FormView { startedAt: string; waitSeconds: number }
/** What the person may know about the new record. By link nothing; else its ID if they can see it. */
export interface FormSent { recordId: Id<'record'> | null }
export interface FormChoices { choices: { id: Id<'record'>; name: string; /** Of the field that the builder chose for telling them apart. */ beside?: string }[]; /** There are more than were sent. */ more: boolean }
/** A file that waits for its form. `id` is the value to send; it is only good for this link and field, and only for a day. */
export type FormFile = Pick<ReadAttachment, 'id' | 'filename' | 'size'>;

export interface FormLinkView {
  id: Id<'formLink'>; name: string; formId: Id<'view'> | Id<'page'>; isOn: boolean; expiresAt: string | null; mostAnswers: number | null; answers: number;
  publishedAt: string; /** null: the account is gone. */ publishedBy: NamedUser | null; /** The form was changed since, and the link still shows the copy. */ hasChanges: boolean;
  /** Why nobody can fill it in, although it is on. */ problem: string | null;
}
/** `secret` is shown this once. */
export interface NewFormLink { id: Id<'formLink'>; secret: string }
