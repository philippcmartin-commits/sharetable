import type { FormView } from '@sharetable/shared';
import { Filling } from './Filling.ts';
import type { FormWay } from './way.ts';

/** Forms that somebody has begun and left for another place in the app. They are there again when they come back, until the page is closed. */
const begun = new Map<string, Filling>();

export function fillingFor(key: string, form: FormView, way: FormWay, address: string): Filling {
  const old = begun.get(key);
  if (old?.isOpen) { if (JSON.stringify(old.form) !== JSON.stringify(form)) old.renew(form); return old; }
  return new Filling(form, way, { address });
}
/** While the form is on the screen. The answer is called when it leaves. */
export function keepForm(key: string, filling: Filling): () => void {
  begun.set(key, filling);
  return () => { if (!filling.isOpen && begun.get(key) === filling) begun.delete(key); };
}
