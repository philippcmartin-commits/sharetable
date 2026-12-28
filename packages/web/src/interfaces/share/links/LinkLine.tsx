import { list, t } from '@sharetable/shared';
import type { ViewLinkSummary } from '@sharetable/shared';
import { Button } from '../../../parts/Button.tsx';
import { MenuButton } from '../../../parts/Menu.tsx';
import { quoted } from '../../../parts/quoted.ts';
import { Say } from '../../../parts/Say.tsx';
import { When } from '../../../parts/When.tsx';
import { endText, openedText, stateOf } from './linkWords.ts';
import styles from './Links.module.css';

/** What can be asked about a link. `on`: switch it on again, after a look at what it shows now. */
export type LinkQuestion = 'pages' | 'on' | 'name' | 'end' | 'password' | 'delete';

/** `canOpen`: a link can be made at all now. */
export function LinkLine({ link, canOpen, onAsk, onOff }: { link: ViewLinkSummary; canOpen: boolean; onAsk: (kind: LinkQuestion) => void; onOff: () => void }) {
  const { text, isOpen } = stateOf(link);
  const broken = link.isOn && isOpen ? link.pages.filter(({ problem }) => problem !== null) : [];
  return (
    <li>
      <div className={styles['about']}>
        <h4>{link.name}</h4>
        <p><span className={styles[isOpen ? 'open' : 'closed']}>{text}</span></p>
        <p className={styles['soft']}>{[endText(link), link.hasPassword && t('with a password'), openedText(link)].filter(Boolean).join(', ')}</p>
        <p className={styles['soft']}>{list(link.pages.map(({ name }) => (name === null ? t('a page that is gone') : quoted(name))))}</p>
        <p className={styles['soft']}>{link.keptBy ? <Say text="Kept open by {name}, made {when}" name={link.keptBy.name} when={<When at={link.createdAt} />} /> : <Say text="Made {when}" when={<When at={link.createdAt} />} />}</p>
        {link.hasOtherRules && <p className={styles['soft']}>{t('There are access rules for certain people, groups or roles on what it shows. They don\'t count for this link.')}</p>}
        {broken.map(({ pageId, name, problem }) => <p key={pageId} className={styles['notice']}>{t('“{page}” isn\'t shown. {problem}.', { page: name ?? '', problem: problem ?? '' })}</p>)}
        {broken.length > 0 && canOpen && <div><Button onClick={() => { onAsk('pages'); }}>{t('Look at the pages and confirm')}</Button></div>}
      </div>
      {link.isOn ? <Button aria-label={t('Switch off {name}', { name: link.name })} onClick={onOff}>{t('Switch off')}</Button>
        : <Button aria-label={t('Switch on {name}', { name: link.name })} disabled={!canOpen} onClick={() => { onAsk('on'); }}>{t('Switch on')}</Button>}
      <MenuButton label={t('More about {name}', { name: link.name })} items={[
        { label: t('Rename'), icon: 'pencil', onSelect: () => { onAsk('name'); } }, ...(canOpen ? [{ label: t('Choose pages'), icon: 'grid' as const, onSelect: () => { onAsk('pages'); } }] : []),
        { label: t('Change the end'), icon: 'clock', onSelect: () => { onAsk('end'); } }, { label: t('Password'), icon: 'lock', onSelect: () => { onAsk('password'); } },
        { label: t('Delete'), icon: 'trash', danger: true, line: true, onSelect: () => { onAsk('delete'); } },
      ]} />
    </li>
  );
}
