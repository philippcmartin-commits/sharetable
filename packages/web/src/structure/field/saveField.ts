import type { BodyInput, FieldDescription, FieldUpdate, Id } from '@sharetable/shared';
import { ApiError } from '../../api/ApiError.ts';
import { call } from '../../api/call.ts';
import { askBeforeOpening } from '../../state/openQuestion.ts';
import { draftOf, isSameContent, requestOf, sentDefault } from './fieldDraft.ts';
import type { FieldDraft } from './fieldDraft.ts';

type Changes = BodyInput<'updateField'>['field'];
/** Only what this person changed, compared with the field as it was when they began. Type and options go together. */
export function changesOf(draft: FieldDraft, opened: FieldDescription): Changes {
  const { name, description, type, options } = requestOf(draft);
  const begins = isSameDefault(draft.default, opened.default) || draft.default === undefined ? undefined : sentDefault(draft);
  return {
    ...(name === opened.name ? {} : { name }), ...(description === opened.description ? {} : { description }), ...(isSameContent(draft, opened) ? {} : { type, options }),
    ...(begins === undefined ? {} : { default: begins }),
  };
}
const isSameDefault = (one: FieldDraft['default'], other: FieldDraft['default']): boolean => JSON.stringify(one ?? null) === JSON.stringify(other ?? null);
/** What this person wrote, on top of a newer state of the field. What they left alone comes from there. */
export function onNewer(draft: FieldDraft, opened: FieldDescription, newest: FieldDescription): FieldDraft {
  const { name, description, type, default: begins } = changesOf(draft, opened);
  const fresh = draftOf(newest);
  return { ...(type === undefined ? fresh : draft), name: name ?? fresh.name, description: description ?? fresh.description, default: begins !== undefined ? draft.default : type === undefined || !fresh.default ? fresh.default : undefined };
}

/** `review`: something would be lost, or others would learn something. `newer`: somebody else changed the field, and nothing was saved. */
type Outcome = { at: 'done'; /** What the person hasn't read yet, for example that a script uses the old name. */ warnings: string[] } | { at: 'newer' } | { at: 'review'; answer: FieldUpdate };
const isAbout = (error: unknown, what: string): boolean => error instanceof ApiError && error.code === 'conflict' && error.path.includes(what);
/** `seen`: the answer of the review that this person has read. Only then the server may take something away. */
export async function saveField(place: { baseId: Id<'base'>; tableId: Id<'table'> }, draft: FieldDraft, opened: FieldDescription, seen: FieldUpdate | null): Promise<Outcome> {
  const field = changesOf(draft, opened);
  if (Object.keys(field).length === 0) return { at: 'done', warnings: [] };
  const params = { ...place, fieldId: opened.id };
  const body = { field, ...(field.type === undefined && field.default === undefined ? {} : { ifRevision: opened.revision }) };
  const ask = async (): Promise<Outcome> => ({ at: 'review', answer: await call('updateField', { params, body: { ...body, dryRun: true } }) });
  try {
    if (field.type !== undefined && !seen) {
      const found = await ask();
      if (found.at === 'review' && (found.answer.loses || found.answer.warnings.length > 0)) return found;
    }
    try {
      const { warnings } = await askBeforeOpening((open) => call('updateField', { params, body: { ...body, acceptLoss: seen?.loses ?? false, ...(open.length > 0 ? { open: open as Id<'table'>[] } : {}) } }));
      return { at: 'done', warnings: seen ? [] : warnings };
    } catch (error) {
      // Somebody wrote a value after the review that would be lost now.
      if (isAbout(error, 'acceptLoss')) return await ask();
      throw error;
    }
  } catch (error) {
    if (isAbout(error, 'ifRevision')) return { at: 'newer' };
    throw error;
  }
}
