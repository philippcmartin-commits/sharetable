import { useState } from 'react';
import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { t } from '@toastable/shared';
import type { Id, ViewLinkSummary, ViewLinksAnswer } from '@toastable/shared';
import { call } from '../../../api/call.ts';
import { Button } from '../../../parts/Button.tsx';
import { Failed, Loading } from '../../../parts/Loading.tsx';
import { NameDialog } from '../../../parts/NameDialog.tsx';
import { Sure } from '../../../parts/Sure.tsx';
import { say, tell } from '../../../parts/Toasts.tsx';
import { useLoad } from '../../../parts/useLoad.ts';
import { AddressDialog } from './AddressDialog.tsx';
import { EndDialog, PasswordDialog } from './LimitDialogs.tsx';
import { LinkLine } from './LinkLine.tsx';
import type { LinkQuestion } from './LinkLine.tsx';
import { MakeLink } from './MakeLink.tsx';
import type { Making } from './MakeLink.tsx';
import styles from './Links.module.css';

type Asking = { kind: 'make'; making: Making } | { kind: 'address'; secret: string; hasPassword: boolean } | { kind: Exclude<LinkQuestion, 'pages' | 'change' | 'on'>; link: ViewLinkSummary };
type Changes = Parameters<typeof call<'updateViewLink'>>[1]['body'];

/** The links with which everybody can look at an interface: what they are, and making, changing and ending them. A part of "Share". */
export function LinksPart({ interfaceId, baseId, mayOpen }: { interfaceId: Id<'interface'>; baseId: Id<'base'>; /** Without this right they can only be closed. */ mayOpen: boolean }) {
  const place = { baseId, interfaceId };
  const loaded = useLoad(`${baseId}/${interfaceId}`, () => call('listViewLinks', { params: place }));
  const [asking, setAsking] = useState<Asking | null>(null);
  const done = (): void => { setAsking(null); };
  const save = async (link: ViewLinkSummary, body: Changes, text?: string): Promise<void> => {
    await call('updateViewLink', { params: { ...place, viewLinkId: link.id }, body });
    loaded.reload();
    if (text) say(text);
  };
  const ask = (kind: LinkQuestion, link: ViewLinkSummary): void => { setAsking(kind === 'pages' || kind === 'change' || kind === 'on' ? { kind: 'make', making: { kind, link } } : { kind, link }); };
  return (
    <section className={styles['part']} aria-label={t('Links to look at it')}>
      <h3>{t('Links to look at it')}</h3>
      <p className={styles['soft']}>{t('Anybody who has a link sees the pages you choose, without an account. They see nothing else of the base, and change something only where you allow it.')}</p>
      {loaded.state === 'failed' ? <Failed error={loaded.error} onRetry={loaded.reload} /> : !loaded.data ? <Loading /> : (
        <All data={loaded.data} mayOpen={mayOpen} onNew={() => { setAsking({ kind: 'make', making: { kind: 'new' } }); }} onAsk={ask}
          onOff={(link) => { tell(save(link, { isOn: false }, t('“{name}” is switched off. Pages that are open close within a minute.', { name: link.name }))); }}
          onOnlyLook={(link) => { tell(save(link, { mayChange: false }, t('With “{name}” people can only look now.', { name: link.name }))); }} />
      )}
      {asking && loaded.data && (
        <Beside>
          {asking.kind === 'make' && <MakeLink {...place} pages={loaded.data.pages} mayAllowChanges={loaded.data.mayAllowChanges} making={asking.making} onClose={done}
            onMade={(made) => { loaded.reload(); if (made) setAsking({ kind: 'address', ...made }); else done(); }} />}
          {asking.kind === 'address' && <AddressDialog secret={asking.secret} hasPassword={asking.hasPassword} reach={loaded.data.reach} onClose={done} />}
          {asking.kind === 'name' && <NameDialog title={t('Name of the link')} button={t('Save')} name={asking.link.name} onSave={(name) => save(asking.link, { name })} onClose={done} />}
          {asking.kind === 'end' && <EndDialog link={asking.link} onSave={(body) => save(asking.link, body)} onClose={done} />}
          {asking.kind === 'password' && <PasswordDialog link={asking.link} onSave={(body) => save(asking.link, body)} onClose={done} />}
          {asking.kind === 'delete' && <Sure title={t('Delete “{name}”', { name: asking.link.name })} button={t('Delete')} onClose={done} text={t('The address stops working for good, also for pages that are open now.')}
            onYes={async () => { await call('removeViewLink', { params: { ...place, viewLinkId: asking.link.id } }); loaded.reload(); }} />}
        </Beside>
      )}
    </section>
  );
}
/** Windows of their own. This part can stand in the form of another window, and what is sent here is no answer to that one. */
const Beside = ({ children }: { children: ReactNode }) => createPortal(<div onSubmit={(event) => { event.stopPropagation(); }}>{children}</div>, document.body);

function All({ data: { links, pages, isAllowed, mayAllowChanges, reach }, mayOpen, onNew, onAsk, onOff, onOnlyLook }: {
  data: ViewLinksAnswer; mayOpen: boolean; onNew: () => void; onAsk: (kind: LinkQuestion, link: ViewLinkSummary) => void; onOff: (link: ViewLinkSummary) => void; onOnlyLook: (link: ViewLinkSummary) => void;
}) {
  const whyNot = !mayOpen ? t('You can close links here. To open one, you need the right to share this interface by link.')
    : !isAllowed ? t('Links are switched off for this Toastable. Whoever manages its settings can allow them there, under “Interfaces by link”.')
    : pages.length === 0 ? t('No page is published yet that a link could show. Forms have links of their own.') : null;
  return (
    <>
      {whyNot !== null && <p className={styles['notice']}>{whyNot}</p>}
      {isAllowed && mayOpen && reach === null && <p className={styles['notice']}>{t('At the moment a link works only on this computer, because nobody can come in from others.')}</p>}
      {links.length > 0 && <ul className={styles['links']} aria-label={t('Links')}>{links.map((link) => (
        <LinkLine key={link.id} link={link} canOpen={whyNot === null} isChanging={mayAllowChanges} onOnlyLook={() => { onOnlyLook(link); }} onAsk={(kind) => { onAsk(kind, link); }} onOff={() => { onOff(link); }} />
      ))}</ul>}
      {mayOpen && <div><Button icon="link" disabled={whyNot !== null} onClick={onNew}>{t('New link')}</Button></div>}
    </>
  );
}
