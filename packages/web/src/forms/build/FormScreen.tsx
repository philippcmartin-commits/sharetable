import { lazy, Suspense, useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { list, t } from '@toastable/shared';
import type { BaseDescription, TableDescription, ViewConfig, ViewDescription } from '@toastable/shared';
import { messageOf } from '../../api/ApiError.ts';
import { Button } from '../../parts/Button.tsx';
import { Loading } from '../../parts/Loading.tsx';
import { usePlain } from '../../state/plain.ts';
import { useStore } from '../../state/store.ts';
import { LOCKED, may, mayChangeView } from '../../structure/rights.ts';
import { ViewDraft, maySave } from '../../table/ViewDraft.ts';
import { MemberForm } from '../fill/MemberForm.tsx';
import { FormEditor } from './FormEditor.tsx';
import { byLink } from './questions.ts';
import styles from './FormScreen.module.css';

const LinksDialog = lazy(() => import('../links/LinksDialog.tsx'));
type Config = Extract<ViewConfig, { type: 'form' }>;
interface Props { base: BaseDescription; table: TableDescription; view: ViewDescription; saved: Config }

/** A view of type form: to build for those who may change it, to fill in for everybody else. */
export default function FormScreen(props: Props) {
  const { base, table, view } = props;
  const mayBuild = mayChangeView(table, view);
  if (mayBuild && maySave(table, view)) return <Building {...props} />;
  const why = !mayBuild ? null : view.locked ? (view.personal ? LOCKED.personal : LOCKED.shared) : t('It uses a field that you can\'t see, so you can\'t change it.');
  return (
    <>
      <Bar table={table} view={view}>{why && <p className={styles['why']}>{why}</p>}<div className={styles['space']} /><Links base={base} table={table} view={view} config={props.saved} /></Bar>
      <MemberForm baseId={base.id} formId={view.id} />
    </>
  );
}
function Bar({ table, view, children }: Pick<Props, 'table' | 'view'> & { children: ReactNode }) {
  return usePlain() ? null : <header className={styles['bar']}><h1>{table.name}<span> / {view.name}</span></h1>{children}</header>;
}

const MODES = [['build', t('Build')], ['look', t('Look at it')], ['fill', t('Fill in')]] as const;
function Building({ base, table, view, saved }: Props) {
  const [draft] = useState(() => new ViewDraft<Config>(base.id, table, view, saved));
  useEffect(() => { draft.update(table, view, saved); }, [draft, table, view, saved]);
  useEffect(() => () => { draft.close(); }, [draft]);
  const { config, isChanged, error } = useStore(draft.state);
  const [wanted, setMode] = useState<(typeof MODES)[number][0]>('build');
  // What the server refused has to be put right first.
  const isPlain = usePlain();
  const mode = isPlain ? 'fill' : error === null ? wanted : 'build';
  const { leftOut } = byLink(config, table, base);
  return (
    <>
      <Bar table={table} view={view}>
        <div role="group" aria-label={t('What to do with the form')} className={styles['modes']}>
          {MODES.map(([id, label]) => <button key={id} type="button" aria-pressed={mode === id} onClick={() => { if (id !== 'build' && isChanged) draft.save(); setMode(id); }}>{label}</button>)}
        </div>
        <div className={styles['space']} />
        {error !== null ? <p role="alert" className={styles['bad']}>{t('Not saved: {problem}', { problem: messageOf(error) })} <Button look="quiet" onClick={() => { draft.save(); }}>{t('Try again')}</Button></p>
          : <span role="status" className={styles['state']}>{isChanged ? t('Saving…') : t('Saved')}</span>}
        <Links base={base} table={table} view={view} config={config} waits={error !== null ? 'failed' : isChanged} onOpen={() => { if (isChanged) draft.save(); }} />
      </Bar>
      {mode === 'build' ? <FormEditor base={base} table={table} config={config} onChange={(changes) => { draft.change(changes); }} />
        // The server says what is asked, so it has to have the newest first.
        : isChanged ? <Loading what={t('Saving')} />
          : (
            <>
              {mode === 'look' && (
                <p className={styles['note']}>{t('This is how the form looks to people of the base. Nothing is sent.')}
                  {leftOut.length > 0 && ` ${leftOut.length === 1 ? t('By link, {names} is left out.', { names: list(leftOut) }) : t('By link, {names} are left out.', { names: list(leftOut) })}`}</p>
              )}
              <MemberForm key={mode} baseId={base.id} formId={view.id} isTrial={mode === 'look'} />
            </>
          )}
    </>
  );
}
/** `waits`: the newest isn't saved yet. A link gets a copy of what is saved, so its window opens only after that. */
function Links({ base, table, view, config, waits = false, onOpen }: Omit<Props, 'saved'> & { config: Config; waits?: boolean | 'failed'; onOpen?: () => void }) {
  const [isOpen, setOpen] = useState(false);
  if (isOpen && waits === 'failed') setOpen(false);
  if (!may(base, 'form.publishLink') && !may(base, 'access.manage')) return null;
  return (
    <>
      <Button icon="link" busy={isOpen && waits !== false} onClick={() => { onOpen?.(); setOpen(true); }}>{t('Links')}</Button>
      {isOpen && !waits && (
        <Suspense>
          <LinksDialog baseId={base.id} formId={view.id} shown={byLink(config, table, base)} onClose={() => { setOpen(false); }}
            whyNot={view.personal ? t('Only you see this view. Share it with everyone first, then it can have a link.') : null} />
        </Suspense>
      )}
    </>
  );
}
