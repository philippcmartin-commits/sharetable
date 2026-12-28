import { createContext, useRef, useState } from 'react';

/** One editor in the form. true: everything it shows is complete. Otherwise it says at the condition what is missing, and puts the focus there. */
type Check = () => boolean;
interface FilterForm { add(check: Check): () => void }
/**
 * Around the filters of a form that saves with a button. Inside it an editor passes on every letter at once, and what is half-written
 * can hold up the form. Without it, as in a view, a half-written condition only waits until it is complete.
 */
export const FilterFormContext = createContext<FilterForm | null>(null);

/** Ask `isComplete` before saving: the filter that is saved is then the one that is shown. */
export function useFilterForm(): { form: FilterForm; isComplete: () => boolean } {
  const checks = useRef(new Set<Check>());
  const [form] = useState<FilterForm>(() => ({ add: (check) => { checks.current.add(check); return () => { checks.current.delete(check); }; } }));
  // Stops at the first one, because only one can have the focus.
  return { form, isComplete: () => [...checks.current].every((check) => check()) };
}
