import { useEffect, useMemo, useState } from 'react';
import type { FormView, Id } from '@toastable/shared';
import { styleOf } from '../../look/style.ts';
import { Failed, Loading } from '../../parts/Loading.tsx';
import { useLoad } from '../../parts/useLoad.ts';
import { peopleOf } from '../../state/people.ts';
import { Filling } from './Filling.ts';
import { FormFill } from './FormFill.tsx';
import { fillingFor, keepForm } from './kept.ts';
import { wayIn } from './way.ts';
import type { FormWay } from './way.ts';
import styles from './FormFill.module.css';

interface Where { baseId: Id<'base'>; /** A view of type form, or a form page of an interface. */ formId: Id<'view'> | Id<'page'>; /** The page as it is being built. It can't be sent. */ isDraft?: boolean }
/** A form for people who are signed in. `isTrial`: they look at it as others will see it, and nothing is sent. */
export function MemberForm({ baseId, formId, isDraft = false, isTrial = isDraft }: Where & { isTrial?: boolean }) {
  // Somebody with an interface only gets no list of people, so there is nobody to choose.
  const way = useMemo(() => wayIn({ baseId, formId, isDraft, people: () => peopleOf(baseId).catch(() => []) }), [baseId, formId, isDraft]);
  const loaded = useLoad(`${baseId}/${formId}${isDraft ? '?draft' : ''}`, way.read);
  if (loaded.state === 'failed') return <Failed error={loaded.error} onRetry={loaded.reload} />;
  if (loaded.state === 'loading') return <Loading />;
  return <div className={styles['place']} style={styleOf(loaded.data.look, { isBehindCard: true })}><Ready key={JSON.stringify(loaded.data)} form={loaded.data} way={way} at={`${baseId}/${formId}`} isTrial={isTrial} /></div>;
}
function Ready({ form, way, at, isTrial }: { form: FormView; way: FormWay; at: string; isTrial: boolean }) {
  const [filling] = useState(() => (isTrial ? new Filling(form, way, { isTrial }) : fillingFor(at, form, way, location.search)));
  useEffect(() => (isTrial ? undefined : keepForm(at, filling)), [at, filling, isTrial]);
  return <FormFill filling={filling} way={way} isTrial={isTrial} />;
}
