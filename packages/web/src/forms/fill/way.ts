import type { FormChoices, FormFile, FormSent, FormView, Id } from '@toastable/shared';
import { call } from '../../api/call.ts';

export interface Named { id: string; name: string; /** What the builder shows beside the name of a record. */ beside?: string | undefined }
/** How a form talks to the server. The rest of this folder doesn't know which of the ways in it is. */
export interface FormWay {
  read(): Promise<FormView>;
  /** `key`: the same for every try of the same filled form, so it is saved once. */ send(values: Record<string, unknown>, key: string): Promise<FormSent>;
  search(fieldId: Id<'field'>, text: string): Promise<FormChoices>;
  upload(fieldId: Id<'field'>, file: File, onProgress: (share: number) => void, signal: AbortSignal): Promise<FormFile>;
  /** Who can be named. By link nobody is asked for a person. */ people(): Promise<readonly Named[]>;
}
export function bodyOf(file: File): FormData { const body = new FormData(); body.append('file', file, file.name); return body; }

/** For people who are signed in. `formId`: a view of a table or a page of an interface. `isDraft`: the page as it is being built, only to look at. */
export function wayIn({ baseId, formId, isDraft = false, people }: { baseId: Id<'base'>; formId: Id<'view'> | Id<'page'>; isDraft?: boolean; people: FormWay['people'] }): FormWay {
  const params = { baseId, formId };
  return {
    read: () => call('readForm', { params, query: isDraft ? { draft: '1' } : {} }),
    send: (values, key) => call('submitForm', { params, body: { values, key } }),
    search: (fieldId, search) => call('searchFormChoices', { params, body: { fieldId, search } }),
    upload: (fieldId, file, onProgress, signal) => call('uploadForForm', { params: { ...params, fieldId }, body: bodyOf(file), onProgress, signal }),
    people,
  };
}
