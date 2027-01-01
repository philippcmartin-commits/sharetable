import { useState } from 'react';
import { t } from '@toastable/shared';
import { call } from '../../../api/call.ts';
import { Button, IconButton } from '../../../parts/Button.tsx';
import { MenuButton } from '../../../parts/Menu.tsx';
import type { MenuItem } from '../../../parts/Menu.tsx';
import { say, tell } from '../../../parts/Toasts.tsx';
import { sayWithUndo } from '../../../drafts/sayWithUndo.ts';
import { goTo, interfacePlace } from '../../../state/place.ts';
import { askPage } from '../../askPage.ts';
import { ShareButton } from '../../share/ShareButton.tsx';
import { mayShare } from '../../share/rights.ts';
import { focusSettings, useBuilding } from '../building.ts';
import { pageMenu } from '../pages/pageMenu.ts';
import { PublishDialog } from '../publish/PublishDialog.tsx';
import styles from './Head.module.css';

const SAVING = { saved: t('Saved'), waiting: t('Saving…'), saving: t('Saving…'), failed: t('Not saved') } as const;
interface Props { isPanelOpen: boolean; onPanel: () => void; isPreview: boolean; /** null: the page is its own preview. */ onPreview: ((isPreview: boolean) => void) | null }
/** How the page stands for readers, and what can be done with all of it. */
export function BuilderHead({ isPanelOpen, onPanel, isPreview, onPreview }: Props) {
  const { base, inside, open, state, config, pageId } = useBuilding();
  const { view, history, saving, conflict } = state;
  const [isAsking, setAsking] = useState(false);
  const hasChanges = !view.isPublished || view.hasChanges || saving !== 'saved' || conflict !== null;
  const [tone, badge] = !view.isPublished ? ['', t('Not published')] : hasChanges ? ['open', t('Changes not published')] : ['on', t('Published')];
  const publish = async (): Promise<void> => {
    if (!await open.flush()) { say(t('The last changes are not saved yet, so nothing can be published.'), { bad: true }); return; }
    if (open.state.get().view.problems.length > 0) { say(t('Something is still missing. It stands above the page.'), { bad: true }); return; }
    setAsking(true);
  };
  const { published } = view;
  const summary = inside.pages.find(({ id }) => id === pageId) ?? { id: pageId, name: view.name, type: config.type };
  const items: MenuItem[] = [
    { label: t('See it as readers do'), icon: 'eye', why: view.isPublished ? undefined : t('Readers have nothing yet.'), onSelect: () => { goTo(interfacePlace(base.id, { interfaceId: inside.id,
      pageId })); } },
    { label: t('Back to the published version'), icon: 'history', why: published === null ? t('It isn\'t published.') : hasChanges ? undefined : t('There are no changes.'), onSelect: () => {
      if (!published) return;
      open.edit(() => published, t('going back to the published version'));
      sayWithUndo(t('This is the published version again.'), open, { onUndone: focusSettings });
    } },
    ...pageMenu(base.id, inside, summary, { isPublished: view.isPublished }),
  ];
  const [undoing, redoing] = [history.past.at(-1)?.label, history.future.at(-1)?.label];
  return (
    <header className={styles['head']}>
      <span className={styles['badge']} data-tone={tone}>{badge}</span>
      <span role="status" className={styles['saving']} data-saving={conflict ? 'failed' : saving}>{conflict ? SAVING.failed : SAVING[saving]}</span>
      <span className={styles['space']} />
      <div className={styles['actions']}>
        <IconButton icon="undo" label={undoing ? t('Undo {what} (Ctrl+Z)', { what: undoing }) : t('Undo')} disabled={!undoing} onClick={() => { open.undo(); }} />
        <IconButton icon="redo" label={redoing ? t('Redo {what} (Ctrl+Shift+Z)', { what: redoing }) : t('Redo')} disabled={!redoing} onClick={() => { open.redo(); }} />
        {onPreview && <Button aria-pressed={isPreview} icon="eye" onClick={() => { onPreview(!isPreview); }}>{t('Preview')}</Button>}
        <Button id="page-settings" icon="gear" aria-expanded={isPanelOpen} onClick={onPanel}>{t('Settings')}</Button>
        <span className={styles['share']}><ShareButton inside={inside} /></span>
        {hasChanges && <Button look="main" disabled={view.publishRefusal !== null} aria-describedby={view.publishRefusal === null ? undefined : 'why-not-published'} onClick={() => { tell(publish());
          }}>{t('Publish')}</Button>}
        <MenuButton label={t('More about this page')} items={items} />
      </div>
      {hasChanges && view.publishRefusal !== null && <p id="why-not-published" className={styles['why']}>{t('You can build this page, but somebody else has to publish it.')} {view.publishRefusal}</p>}
      {isAsking && <PublishDialog onClose={() => { setAsking(false); }} onPublish={async (tables) => {
        open.update(await call('publishPage', { params: { baseId: base.id, interfaceId: inside.id, pageId }, body: { ifRevision: open.state.get().view.revision, open: tables } }));
        say(t('"{name}" is published.', { name: view.name }), mayShare(inside) ? { action: { label: t('Share it'), run: () => { askPage({ kind: 'share', baseId: base.id, inside }); } } } : {});
      }} />}
    </header>
  );
}
