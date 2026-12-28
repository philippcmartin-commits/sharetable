import { goThrough, isEmptyCell, t } from '@sharetable/shared';
import type { AnswerCells, Field, FormQuestion, FormView } from '@sharetable/shared';
import { blankAnswer, readAnswer } from './answers.ts';
import type { Answer, Answers } from './answers.ts';

type Asked = Pick<FormView, 'questions' | 'timeZone'>;
const NEEDS_ANSWER = t('This question needs an answer');
const answerTo = (question: FormQuestion, answers: Answers): Answer => answers.get(question.fieldId) ?? blankAnswer(question);

/** Which questions are asked now, by the same rules as on the server. What can't be read yet counts as empty. */
export function askedNow({ questions, timeZone }: Asked, answers: Answers, nowMs: number): { asked: FormQuestion[]; cells: AnswerCells } {
  const [names, files] = [new Map<string, string>(), new Map<string, { filename: string; mediaType: string; size: number }>()];
  for (const answer of answers.values()) {
    if (answer.as === 'chosen') for (const { id, name } of answer.chosen) names.set(id, name);
    if (answer.as === 'files') for (const { id, name, type, size } of answer.files) if (id !== null) files.set(id, { filename: name, mediaType: type, size });
  }
  const context = {
    field: (id: string) => questions.find(({ fieldId }) => fieldId === id)?.field as Field | undefined,
    linkName: (id: string) => names.get(id) ?? '', user: (id: string) => { const name = names.get(id); return name === undefined ? undefined : { name }; }, file: (id: string) => files.get(id),
    timeZone, nowMs,
  };
  return goThrough(questions, context, (question) => { const read = readAnswer(question, answerTo(question, answers), timeZone); return 'cell' in read ? read.cell : null; });
}
/** What is wrong with the answers, by question, in the order of the form. */
export function problemsIn(asked: readonly FormQuestion[], answers: Answers, timeZone: string): Map<string, string> {
  return new Map(asked.flatMap((question) => {
    const read = readAnswer(question, answerTo(question, answers), timeZone);
    if ('problem' in read) return [[question.fieldId, read.problem] as const];
    return question.required && isEmptyCell(read.cell) ? [[question.fieldId, NEEDS_ANSWER] as const] : [];
  }));
}
