import { t } from '@sharetable/shared';
import type { FormView, Id } from '@sharetable/shared';
import { ApiError, messageOf } from '../../api/ApiError.ts';
import { newKey } from '../../api/newKey.ts';
import { holdPage } from '../../state/leaving.ts';
import { createStore } from '../../state/store.ts';
import type { Store } from '../../state/store.ts';
import { sizeText } from '../../files/fileKinds.ts';
import { blankAnswer, firstAnswer } from './answers.ts';
import type { AddedFile, Answer, Answers } from './answers.ts';
import { askedNow, problemsIn } from './asking.ts';
import { filledFrom, textsIn } from './prefill.ts';
import type { FormWay } from './way.ts';

type FieldId = Id<'field'>;
interface FillState {
  answers: Answers; /** By question. */ problems: ReadonlyMap<string, string>;
  /** About the form as a whole. `canSendAnew`: an answer has arrived, and was changed since. */ wrong: { text: string; canSendAnew: boolean } | null;
  /** The question that needs a look first. A new object each time, so that the focus goes there again. */ look: { fieldId: string } | null;
  isBusy: boolean; isSent: boolean;
}
const ARRIVED_BEFORE = t('Your answers had already arrived when you changed them. What you changed since is not saved.');

/** One form while somebody fills it in: what they wrote, what is wrong with it, and sending it once. */
export class Filling {
  readonly state: Store<FillState>;
  readonly #way: FormWay;
  /** Only to look at: nothing leaves the browser. */ readonly #isTrial: boolean;
  readonly #address: string;
  #form: FormView;
  #key = newKey();
  readonly #touched = new Set<string>();
  readonly #waiting = new Map<string, { file: File; stop: AbortController }>();
  #uploads: Promise<void> = Promise.resolve();
  #release: (() => void) | null = null;
  /** `address`: what stands after "?" in the address bar. */
  constructor(form: FormView, way: FormWay, { isTrial = false, address = '' }: { isTrial?: boolean; address?: string } = {}) {
    this.#form = form; this.#way = way; this.#isTrial = isTrial; this.#address = address;
    this.state = createStore(this.#fresh());
    this.#prefill();
  }
  get form(): FormView { return this.#form; }
  /** Something was written that isn't sent. */
  get isOpen(): boolean { return this.#touched.size > 0 && !this.state.get().isSent; }

  /** The form was changed while somebody had it open. What still fits stays. */
  renew(form: FormView): void {
    this.#form = form;
    const { answers } = this.state.get();
    this.#put({ answers: new Map(form.questions.map((question) => {
      const old = answers.get(question.fieldId);
      return [question.fieldId, old?.as === blankAnswer(question).as && this.#touched.has(question.fieldId) ? old : firstAnswer(question, form.timeZone)];
    })), problems: new Map(), wrong: null });
  }
  write(fieldId: FieldId, answer: Answer): void {
    this.#touched.add(fieldId);
    if (!this.#isTrial) this.#release ??= holdPage();
    this.#answer(fieldId, answer);
  }

  addFiles(fieldId: FieldId, files: readonly File[]): void {
    const { mostBytes, most } = this.#form.files;
    // Files at a question that isn't asked any more aren't sent, and nobody can see them to take them out.
    const { answers } = this.state.get();
    let room = most - askedNow(this.#form, answers, Date.now()).asked.reduce((sum, question) => sum + this.#filesOf(question.fieldId).length, 0);
    const added: AddedFile[] = [];
    let refused: string | null = null;
    for (const file of files) {
      if (file.size > mostBytes) { refused = t('{name} is too large. A file can have at most {size}.', { name: file.name, size: sizeText(mostBytes) }); continue; }
      if (room <= 0) { refused = t('At most {count} files fit into one answer.', { count: most }); break; }
      room -= 1;
      const key = newKey();
      added.push({ key, name: file.name, size: file.size, type: file.type, id: null, share: 0, problem: null });
      this.#waiting.set(key, { file, stop: new AbortController() });
    }
    if (added.length > 0) this.write(fieldId, { as: 'files', files: [...this.#filesOf(fieldId), ...added] });
    if (refused !== null) this.#problem(fieldId, refused);
    for (const { key } of added) this.#upload(fieldId, key);
  }
  takeOut(fieldId: FieldId, key: string): void {
    this.#waiting.get(key)?.stop.abort();
    this.#waiting.delete(key);
    this.write(fieldId, { as: 'files', files: this.#filesOf(fieldId).filter((file) => file.key !== key) });
  }
  tryAgain(fieldId: FieldId, key: string): void { this.#change(fieldId, key, { problem: null, share: 0 }); this.#upload(fieldId, key); }

  /** Looks at the answers first. What is wrong is shown at its question, and what was written stays in any case. */
  async send(): Promise<void> {
    if (this.state.get().isBusy || this.state.get().isSent) return;
    const { answers } = this.state.get();
    const { asked, cells } = askedNow(this.#form, answers, Date.now());
    const problems = problemsIn(asked, answers, this.#form.timeZone);
    const [first] = problems.keys();
    if (first !== undefined) { this.#put({ problems, wrong: null, look: { fieldId: first } }); return; }
    if (this.#isTrial) { this.#put({ isSent: true, problems, wrong: null }); return; }
    this.#put({ isBusy: true, problems, wrong: null });
    try {
      await this.#way.send(cells, this.#key);
      this.#letGo();
      this.#put({ isBusy: false, isSent: true });
    } catch (error) {
      const [part, at] = error instanceof ApiError ? error.path : [];
      if (part === 'values' && asked.some(({ fieldId }) => fieldId === at)) { this.#put({ isBusy: false, problems: new Map([[String(at), messageOf(error)]]), look: { fieldId: String(at) } }); return; }
      const hasArrived = error instanceof ApiError && error.code === 'idempotencyMismatch';
      this.#put({ isBusy: false, wrong: { text: hasArrived ? ARRIVED_BEFORE : this.#withComfort(error), canSendAnew: hasArrived } });
    }
  }
  /** What was changed after an answer had arrived becomes an answer of its own. */
  sendAnew(): Promise<void> { this.#key = newKey(); return this.send(); }
  /** An empty form for the next answer. */
  again(): void {
    this.#key = newKey();
    this.#letGo();
    this.state.set(this.#fresh());
    this.#prefill();
  }

  #fresh(): FillState {
    return { answers: new Map(this.#form.questions.map((question) => [question.fieldId, firstAnswer(question, this.#form.timeZone)])), problems: new Map(), wrong: null, look: null, isBusy: false, isSent: false };
  }
  #prefill(): void {
    const { mayPrefill, questions, timeZone } = this.#form;
    if (!mayPrefill) return;
    const key = this.#key;
    for (const [fieldId, texts] of textsIn(this.#address, questions)) {
      const question = questions.find((one) => one.fieldId === fieldId);
      if (!question) continue;
      void filledFrom(question, texts, timeZone, this.#way).catch(() => ({ remark: t('The value in the address could not be looked up. Choose it here.') })).then((filled) => {
        // Somebody was quicker, or has begun the next answer.
        if (key !== this.#key || this.#touched.has(fieldId)) return;
        if ('answer' in filled) this.#answer(question.fieldId, filled.answer); else this.#problem(fieldId, filled.remark);
      });
    }
  }
  #withComfort(error: unknown): string { return error instanceof ApiError && error.code === 'offline' ? t('{problem} What you wrote is still here. Try again.', { problem: error.message }) : messageOf(error); }
  #letGo(): void { this.#touched.clear(); this.#release?.(); this.#release = null; }
  #put(changes: Partial<FillState>): void { this.state.set((state) => ({ ...state, ...changes })); }
  #answer(fieldId: string, answer: Answer): void {
    this.state.set((state) => ({ ...state, answers: new Map(state.answers).set(fieldId, answer), problems: new Map([...state.problems].filter(([id]) => id !== fieldId)) }));
  }
  #problem(fieldId: string, text: string): void { this.state.set((state) => ({ ...state, problems: new Map(state.problems).set(fieldId, text) })); }

  #filesOf(fieldId: string): readonly AddedFile[] { const answer = this.state.get().answers.get(fieldId); return answer?.as === 'files' ? answer.files : []; }
  #change(fieldId: string, key: string, changes: Partial<AddedFile>): void {
    this.#answer(fieldId, { as: 'files', files: this.#filesOf(fieldId).map((file) => (file.key === key ? { ...file, ...changes } : file)) });
  }
  /** One after the other, because the server takes only a few at once. */
  #upload(fieldId: FieldId, key: string): void {
    this.#uploads = this.#uploads.then(async () => {
      const waiting = this.#waiting.get(key);
      if (!waiting) return;
      try {
        const id = this.#isTrial ? key : (await this.#way.upload(fieldId, waiting.file, (share) => { if (this.#waiting.has(key)) this.#change(fieldId, key, { share }); }, waiting.stop.signal)).id;
        if (this.#waiting.delete(key)) this.#change(fieldId, key, { id, share: 1 });
      } catch (error) { if (this.#waiting.has(key)) this.#change(fieldId, key, { problem: messageOf(error) }); }
    });
  }
}
