import { useRef, useState } from 'react';
import { t } from '@sharetable/shared';
import type { FormLinkView } from '@sharetable/shared';
import { Button } from '../../parts/Button.tsx';
import { COPY_BY_HAND, copyText } from '../../parts/copyText.ts';
import { Dialog } from '../../parts/Dialog.tsx';
import { FormError } from '../../parts/FormError.tsx';
import { TextField } from '../../parts/TextField.tsx';
import { useSubmit } from '../../parts/useSubmit.ts';
import { addressFor, endOfDay, isOnlyHere, lastDay, warningsFor } from './linkTexts.ts';
import type { ShownByLink } from './linkTexts.ts';
import styles from './Links.module.css';

interface Limits { expiresAt: string | null; mostAnswers: number | null }
interface Written { day: string; most: string }
const limitsFrom = ({ day, most }: Written): Limits => ({ expiresAt: day ? endOfDay(day) : null, mostAnswers: most.trim() ? Number(most) : null });
const problemWith = ({ most }: Written): string | null => (most.trim() === '' || (/^\d{1,7}$/.test(most.trim()) && Number(most) >= 1 && Number(most) <= 1_000_000) ? null : t('Write a whole number from 1 to 1,000,000'));

function LimitFields({ written, problem, dayError, onWrite }: { written: Written; problem: string | null; dayError: string | null; onWrite: (written: Written) => void }) {
  return (
    <div className={styles['limits']}>
      <TextField label={t('Last day')} type="date" max="9999-12-31" value={written.day} hint={t('Empty: it has no end.')} error={dayError} onChange={(day) => { onWrite({ ...written, day }); }} />
      <TextField label={t('Most answers')} inputMode="numeric" autoComplete="off" value={written.most} hint={t('Empty: as many as come.')} error={problem} onChange={(most) => { onWrite({ ...written, most }); }} />
    </div>
  );
}
export function NewLink({ shown, onCreate, onClose }: { shown: ShownByLink; onCreate: (link: { name: string } & Limits) => Promise<void>; onClose: () => void }) {
  const [name, setName] = useState('');
  const [written, setWritten] = useState<Written>({ day: '', most: '' });
  const problem = problemWith(written);
  const { busy, submit, error, errorAt } = useSubmit(async () => { if (name.trim() && !problem) await onCreate({ name: name.trim(), ...limitsFrom(written) }); });
  const warnings = warningsFor(shown);
  return (
    <Dialog title={t('New link')} onClose={onClose} onSubmit={submit}
      actions={<><Button onClick={onClose}>{t('Cancel')}</Button><Button look="main" type="submit" busy={busy} disabled={!name.trim() || problem !== null || shown.missing.length > 0}>{t('Create link')}</Button></>}>
      <TextField label={t('Name')} value={name} required maxLength={255} autoComplete="off" hint={t('Only you and others who manage links see it, for example where you use the link.')} error={errorAt('name')} onChange={setName} />
      <LimitFields written={written} problem={problem ?? errorAt('mostAnswers')} dayError={errorAt('expiresAt')} onWrite={setWritten} />
      {warnings.length > 0 && <div className={styles['notice']} role="note"><h3>{t('What strangers get to see')}</h3><ul>{warnings.map((warning) => <li key={warning}>{warning}</li>)}</ul></div>}
      <FormError>{error}</FormError>
    </Dialog>
  );
}
export function LimitsDialog({ link, onSave, onClose }: { link: FormLinkView; onSave: (changes: Partial<Limits>) => Promise<void>; onClose: () => void }) {
  const [before] = useState<Written>({ day: link.expiresAt === null ? '' : lastDay(link.expiresAt), most: link.mostAnswers === null ? '' : String(link.mostAnswers) });
  const [written, setWritten] = useState(before);
  const problem = problemWith(written);
  const { busy, submit, error, errorAt } = useSubmit(async () => {
    if (problem) return;
    const { expiresAt, mostAnswers } = limitsFrom(written);
    // Only what is different, because opening it for longer needs more rights than anything else here.
    const changes = { ...(written.day === before.day ? {} : { expiresAt }), ...(written.most.trim() === before.most ? {} : { mostAnswers }) };
    if (Object.keys(changes).length > 0) await onSave(changes);
    onClose();
  });
  return (
    <Dialog title={t('Limits of “{name}”', { name: link.name })} onClose={onClose} onSubmit={submit}
      actions={<><Button onClick={onClose}>{t('Cancel')}</Button><Button look="main" type="submit" busy={busy} disabled={problem !== null}>{t('Save')}</Button></>}>
      <LimitFields written={written} problem={problem ?? errorAt('mostAnswers')} dayError={errorAt('expiresAt')} onWrite={setWritten} />
      <FormError>{error}</FormError>
    </Dialog>
  );
}
/** The address, this once: the server keeps only a fingerprint of it. */
export function AddressDialog({ secret, onClose }: { secret: string; onClose: () => void }) {
  const address = addressFor(location.origin, secret);
  const input = useRef<HTMLInputElement>(null);
  const [said, setSaid] = useState('');
  return (
    <Dialog title={t('The link is ready')} onClose={onClose} actions={<Button onClick={onClose}>{t('Close')}</Button>}>
      <p>{t('Copy it now. It is shown only this once. If it gets lost, make a new link and delete this one.')}</p>
      <input ref={input} className={styles['address']} readOnly value={address} aria-label={t('Address of the form')} onFocus={({ target }) => { target.select(); }} />
      <div className={styles['copy']}><Button icon="copy" onClick={() => {
        void copyText(address, input.current).then((isDone) => { setSaid(isDone ? t('Copied.') : COPY_BY_HAND); }); }}>{t('Copy link')}</Button><p role="status">{said}</p></div>
      {isOnlyHere(location.hostname) && <p className={styles['soft']}>
        {t('This address begins with the name of this computer for itself, so it only works here. Others need the address at which they can reach the app, with the same ending.')}</p>}
    </Dialog>
  );
}
