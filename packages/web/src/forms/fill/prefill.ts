import { t } from '@sharetable/shared';
import type { FormQuestion } from '@sharetable/shared';
import { readDate } from '../../fields/editors/DateEditor.tsx';
import { isNumeric } from '../../fields/look.ts';
import { decimalSign } from '../../fields/numerals.ts';
import { parseNumber } from '../../fields/parse.ts';
import { blankAnswer, dayAnswer, lookOfQuestion } from './answers.ts';
import type { Answer } from './answers.ts';
import type { FormWay, Named } from './way.ts';

/** `remark`: what stands in the address doesn't fit the question. */
type Filled = { answer: Answer } | { remark: string };
const same = (a: string, b: string): boolean => a.trim().toLowerCase() === b.trim().toLowerCase();
const YES = /^(1|true|yes|on|checked)$/i;
const NO = /^(0|false|no|off|)$/i;

/** The texts in the address for each question: `?<ID or name of the field>=text`. Several choices stand one after the other with the same name, or with commas between. */
export function textsIn(search: string, questions: readonly FormQuestion[]): Map<string, string[]> {
  const given = [...new URLSearchParams(search)];
  return new Map(questions.flatMap(({ fieldId, field }) => {
    const byId = given.filter(([name]) => name === fieldId);
    const found = (byId.length > 0 ? byId : given.filter(([name]) => same(name, field.name))).map(([, text]) => text);
    return found.length > 0 ? [[fieldId, found] as const] : [];
  }));
}
/** The texts of one question as its answer. Records and people are looked up by name. */
export async function filledFrom(question: FormQuestion, texts: readonly string[], timeZone: string, way: Pick<FormWay, 'search' | 'people'>): Promise<Filled> {
  const { field, fieldId } = question;
  const text = texts.at(-1) ?? '';
  const given = { text: text.slice(0, 80) };
  switch (blankAnswer(question).as) {
    // An address is made once and opened in every language, so its numbers have a point. The person sees and changes them in their own way.
    case 'text': {
      if (isNumeric(lookOfQuestion(question, timeZone))) return { answer: { as: 'text', text: text.trim().replace(/^([-+]?\d+)\.(\d+)(?=%?$)/, `$1${decimalSign()}$2`) } };
      return { answer: { as: 'text', text: field.type === 'longText' ? text : text.replace(/[\r\n]+/g, ' ') } };
    }
    case 'tick': return YES.test(text.trim()) || NO.test(text.trim()) ? { answer: { as: 'tick', isOn: YES.test(text.trim()) } } : { remark: t('The address has “{text}” here, which is neither yes nor no.', given) };
    case 'stars': {
      const stars = parseNumber(text);
      const most = field.type === 'rating' ? field.options.max : 0;
      return stars !== null && Number.isInteger(stars) && stars >= 0 && stars <= most ? { answer: { as: 'stars', stars } } : { remark: t('The address has “{text}” here, which isn\'t a whole number up to {most}.', { ...given, most }) };
    }
    case 'day': return dayFrom(question, text, timeZone) ?? { remark: field.type === 'date' ? t('The address has “{text}” here, which isn\'t a date.', given) : t('The address has “{text}” here, which isn\'t a date with a time.', given) };
    case 'files': return { remark: t('The address has “{text}” here, which can\'t be a file.', given) };
    case 'chosen': {
      const isMany = !(field.type === 'singleSelect' || field.type === 'singleUser' || (field.type === 'link' && field.options.single));
      const chosen: Named[] = [];
      for (const one of isMany ? texts : [text]) {
        const whole = await lookUp(one);
        const parts = whole || !isMany ? [whole] : await Promise.all(one.split(',').map(lookUp));
        if (!parts.every((part) => part !== undefined)) return { remark: t('The address has “{text}” here, which isn\'t one of the choices.', { text: one.slice(0, 80) }) };
        for (const part of parts) if (!chosen.some(({ id }) => id === part.id)) chosen.push(part);
      }
      return { answer: { as: 'chosen', chosen } };
    }
  }
  async function lookUp(name: string): Promise<Named | undefined> {
    const byName = (all: readonly Named[]): Named | undefined => { const [found, other] = all.filter((one) => same(one.name, name)); return other ? undefined : found; };
    if (field.type === 'singleSelect' || field.type === 'multiSelect') { const found = byName(field.options.options); return found && { id: found.id, name: found.name }; }
    if (field.type === 'link') return name.trim().length < 2 ? undefined : byName((await way.search(fieldId, name.trim().slice(0, 100))).choices);
    return byName(await way.people());
  }
}
function dayFrom(question: FormQuestion, text: string, timeZone: string): Filled | null {
  const look = lookOfQuestion(question, timeZone);
  if (look.as !== 'date' && look.as !== 'dateTime') return null;
  const read = readDate(text, look, null);
  if ('problem' in read) return null;
  if (read.value === null) return { answer: blankAnswer(question) };
  const answer = dayAnswer(question, String(read.value), timeZone);
  return answer && { answer };
}
