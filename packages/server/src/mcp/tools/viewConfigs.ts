import { AppError } from '@toastable/shared';
import { isObject } from '../messages.ts';

type Config = Record<string, unknown>;
const COMMON: Config = { filter: null, sort: [], fields: [], color: null };
/** What a view of this type has before anybody chose something. The fields that a view can't do without are missing, and the route asks for them. */
const EMPTY: Readonly<Record<string, Config>> = {
  grid: { ...COMMON, group: [], rowHeight: 'short' }, kanban: { ...COMMON, coverFieldId: null }, calendar: { ...COMMON, endFieldId: null }, gallery: { ...COMMON, coverFieldId: null },
  timeline: { ...COMMON, group: [] }, form: { title: '', intro: '', thanks: '', fields: [] },
};
/** `sent` over what is there. Another type begins anew. */
export function filledView(sent: Config, before: Config | null = null): Config {
  // It shows people the effect of a field they must not see. Only a person who knows that should decide it.
  if (sent['mayReveal'] === true || before?.['mayReveal'] === true) {
    throw new AppError('notAllowed', 'A view with "mayReveal" shows people the effect of fields they can\'t see. Only a person can set it up, in the app', { path: ['config', 'mayReveal'] });
  }
  const type = sent['type'] ?? before?.['type'];
  const kept = before?.['type'] === type ? before : typeof type === 'string' && Object.hasOwn(EMPTY, type) ? EMPTY[type] : {};
  const { mayReveal: _, ...all }: Config = { ...kept, ...sent, type };
  return type === 'form' ? filledForm(all) : all;
}
export function filledForm(form: Config): Config {
  return Array.isArray(form['fields']) ? { ...form, fields: form['fields'].map(filledQuestion) } : form;
}
const filledQuestion = (question: unknown): unknown => {
  if (typeof question === 'string') return { fieldId: question, required: false, showIf: null, linkChoices: null };
  return isObject(question) ? { required: false, showIf: null, linkChoices: null, ...question } : question;
};

/** Everything a page may do has to be named. What is not named is not allowed. */
const SOURCE: Config = { filter: null, sort: [], fields: [], allowCreate: false, allowDelete: false, allowComments: false, detailPageId: null };
const PAGE: Readonly<Record<string, Config>> = {
  list: { layout: { as: 'grid', group: [], rowHeight: 'short' }, userFilters: [], buttons: [] }, record: { buttons: [] }, dashboard: { items: [] },
  form: { title: '', intro: '', thanks: '', fields: [] }, overview: { text: '', pageIds: [] },
};
const filledSource = (source: unknown): unknown => {
  if (!isObject(source)) return source;
  const { fields, rows } = source;
  // A row with one field can be only its ID, like the field itself.
  const placed = Array.isArray(rows) ? { rows: rows.map((row: unknown) => (typeof row === 'string' ? [row] : row)) } : {};
  return { ...SOURCE, ...source, ...placed, ...(Array.isArray(fields) ? { fields: fields.map((field: unknown) => (
    typeof field === 'string' ? { fieldId: field, editable: false } : isObject(field) ? { editable: false, ...field } : field)) } : {}) };
};
export function filledPage(sent: Config, before: Config | null = null): Config {
  const type = sent['type'] ?? before?.['type'];
  const all: Config = { ...(before?.['type'] === type ? before : typeof type === 'string' && Object.hasOwn(PAGE, type) ? PAGE[type] : {}), ...sent, type };
  if (type === 'form') return filledForm(all);
  if (type === 'dashboard') return { ...all, items: Array.isArray(all['items']) ? all['items'].map((item: unknown) => (isObject(item) && 'source' in item ? { ...item, source: filledSource(item['source']) } : item)) : all['items'] };
  return 'source' in all ? { ...all, source: filledSource(all['source']) } : all;
}
