import type { FormConfig } from '@toastable/shared';

/** Which text is being written, so that its letters are taken back together. null: something else than one text was changed, and that is one change of its own. */
export function formTopic(before: FormConfig, changes: Partial<FormConfig>): string | null {
  const [key, more] = Object.keys(changes);
  if (key === undefined || more !== undefined) return null;
  if (key === 'look') return 'form look'; // no text
  if (key !== 'fields') return typeof changes[key as keyof FormConfig] === 'string' ? `form ${key}` : null; // no text
  const next = changes.fields ?? [];
  if (next.length !== before.fields.length) return null;
  const changed = next.filter((field, index) => field !== before.fields[index]);
  const [one] = changed;
  const old = one && before.fields.find(({ fieldId }) => fieldId === one.fieldId);
  if (changed.length !== 1 || !one || !old) return null;
  const texts = (Object.keys(one) as (keyof typeof one)[]).filter((name) => one[name] !== old[name]);
  // no text
  return texts.length === 1 && texts[0] && typeof one[texts[0]] === 'string' && typeof old[texts[0]] === 'string' ? `form ${one.fieldId} ${texts[0]}` : null;
}
