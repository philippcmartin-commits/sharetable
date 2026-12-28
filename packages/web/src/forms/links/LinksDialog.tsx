import { useState } from 'react';
import { locale, t } from '@sharetable/shared';
import type { FormLinkView, Id } from '@sharetable/shared';
import { call } from '../../api/call.ts';
import { Button } from '../../parts/Button.tsx';
import { Dialog } from '../../parts/Dialog.tsx';
import { Failed, Loading } from '../../parts/Loading.tsx';
import { MenuButton } from '../../parts/Menu.tsx';
import { NameDialog } from '../../parts/NameDialog.tsx';
import { Say } from '../../parts/Say.tsx';
import { Sure } from '../../parts/Sure.tsx';
import { say, tell } from '../../parts/Toasts.tsx';
import { useLoad } from '../../parts/useLoad.ts';
import { When } from '../../parts/When.tsx';
import { answersText, lastDay, stateOf, warningsFor } from './linkTexts.ts';
import type { ShownByLink } from './linkTexts.ts';
import { AddressDialog, LimitsDialog, NewLink } from './LinkForms.tsx';
import styles from './Links.module.css';

interface Props {
  baseId: Id<'base'>; /** A view of type form, or a form page of an interface. */ formId: Id<'view'> | Id<'page'>;
  /** Names what strangers see beyond the questions: `byLink` in `../build/questions.ts`. */ shown: ShownByLink; /** The form can't have a new link now, and this says why. */ whyNot: string | null; onClose: () => void;
}
type Asking = { kind: 'new' } | { kind: 'address'; secret: string } | { kind: 'rename' | 'limits' | 'delete' | 'again'; link: FormLinkView };
/** The links of a form: who can fill it in without an account. */
export default function LinksDialog({ baseId, formId, shown, whyNot, onClose }: Props) {
  const form = { baseId, formId };
  const loaded = useLoad(`${baseId}/${formId}`, () => call('listFormLinks', { params: form }));
  const [asking, setAsking] = useState<Asking | null>(null);
  const done = (): void => { setAsking(null); };
  const save = async (link: FormLinkView, body: Parameters<typeof call<'updateFormLink'>>[1]['body'], text?: string): Promise<void> => {
    await call('updateFormLink', { params: { ...form, formLinkId: link.id }, body });
    loaded.reload();
    if (text) say(text);
  };
  const links = loaded.data?.links;
  return (
    <>
      <Dialog title={t('Links to this form')} size="l" onClose={onClose}
        actions={<><Button onClick={onClose}>{t('Close')}</Button><Button look="main" icon="plus" disabled={whyNot !== null} onClick={() => { setAsking({ kind: 'new' }); }}>{t('New link')}</Button></>}>
        <p>{t('Anybody who has a link can fill in the form without an account. They see its texts, its questions and the choices in them, and nothing else of the base.')}</p>
        {whyNot && <p className={styles['notice']}>{whyNot}</p>}
        {loaded.state === 'failed' ? <Failed error={loaded.error} onRetry={loaded.reload} /> : !links ? <Loading /> : links.length === 0 ? <p className={styles['soft']}>{t('There is no link yet.')}</p> : (
          <ul className={styles['links']} aria-label={t('Links')}>
            {links.map((link) => <Line key={link.id} link={link} onAsk={(kind) => { setAsking({ kind, link }); }}
              onSwitch={() => { tell(save(link, { isOn: !link.isOn }, link.isOn ? t('“{name}” is switched off. Whoever opens it reads that the form is closed.', { name: link.name })
                : t('“{name}” is open again.', { name: link.name }))); }} />)}
          </ul>
        )}
      </Dialog>
      {asking?.kind === 'new' && <NewLink shown={shown} onClose={done} onCreate={async (body) => { const { secret } = await call('createFormLink', { params: form, body }); loaded.reload(); setAsking({ kind: 'address', secret }); }} />}
      {asking?.kind === 'address' && <AddressDialog secret={asking.secret} onClose={done} />}
      {asking?.kind === 'rename' && <NameDialog title={t('Name of the link')} label={t('Name')} button={t('Save')} name={asking.link.name} onSave={(name) => save(asking.link, { name })} onClose={done} />}
      {asking?.kind === 'limits' && <LimitsDialog link={asking.link} onSave={(body) => save(asking.link, body)} onClose={done} />}
      {asking?.kind === 'again' && <Sure title={t('Publish the form again')} button={t('Publish again')} onClose={done} onYes={() => save(asking.link, { publishAgain: true }, t('The link shows the form as it is now.'))}
        text={[t('Whoever has the link gets the form as it is now. The address stays the same.'), ...warningsFor(shown)].join(' ')} />}
      {asking?.kind === 'delete' && <Sure title={t('Delete “{name}”', { name: asking.link.name })} button={t('Delete')} onClose={done} text={t('The address stops working for good. The answers that came in stay in the table.')}
        onYes={async () => { await call('removeFormLink', { params: { ...form, formLinkId: asking.link.id } }); loaded.reload(); }} />}
    </>
  );
}
function Line({ link, onAsk, onSwitch }: { link: FormLinkView; onAsk: (kind: 'rename' | 'limits' | 'delete' | 'again') => void; onSwitch: () => void }) {
  const { text, isOpen } = stateOf(link);
  return (
    <li>
      <div className={styles['about']}>
        <h3>{link.name}</h3>
        <p><span className={styles[isOpen ? 'open' : 'closed']}>{text}</span></p>
        <p className={styles['soft']}>{[answersText(link), link.expiresAt !== null && t('open until {day}',
          { day: new Date(`${lastDay(link.expiresAt)}T12:00`).toLocaleDateString(locale(), { dateStyle: 'medium' }) })].filter(Boolean).join(', ')}</p>
        <p className={styles['soft']}>{link.publishedBy ? <Say text="Published {when} by {name}" when={<When at={link.publishedAt} />} name={link.publishedBy.name} />
          : <Say text="Published {when}" when={<When at={link.publishedAt} />} />}</p>
        {link.hasChanges && <p className={styles['changed']}>{t('The form was changed since. The link still shows it as it was.')} <Button look="quiet" onClick={() => { onAsk('again'); }}>{t('Publish again')}</Button></p>}
      </div>
      <Button aria-label={link.isOn ? t('Switch off {name}', { name: link.name }) : t('Switch on {name}', { name: link.name })} onClick={onSwitch}>{link.isOn ? t('Switch off') : t('Switch on')}</Button>
      <MenuButton label={t('More about {name}', { name: link.name })} items={[
        { label: t('Rename'), icon: 'pencil', onSelect: () => { onAsk('rename'); } }, { label: t('End and number of answers'), icon: 'clock', onSelect: () => { onAsk('limits'); } },
        { label: t('Delete'), icon: 'trash', danger: true, line: true, onSelect: () => { onAsk('delete'); } },
      ]} />
    </li>
  );
}
