import { useState } from 'react';
import { VIEW_LINK, t, tCount } from '@sharetable/shared';
import type { ViewLinkSummary } from '@sharetable/shared';
import { Button } from '../../../parts/Button.tsx';
import { Dialog } from '../../../parts/Dialog.tsx';
import { FormError } from '../../../parts/FormError.tsx';
import { TextField } from '../../../parts/TextField.tsx';
import { quotedList } from '../../../parts/quoted.ts';
import { useSubmit } from '../../../parts/useSubmit.ts';
import { endOf, lastDayOf, suggestedDay } from './linkWords.ts';
import styles from './Links.module.css';

/** `day` stays there while "never" is ticked, so it comes back with it. */
export interface End { day: string; isNever: boolean }
/** undefined: it isn't said yet. */
export const endFrom = ({ day, isNever }: End): string | null | undefined => (isNever ? null : day ? endOf(day) : undefined);
export function EndFields({ end, error, onChange }: { end: End; error: string | null; onChange: (end: End) => void }) {
  return (
    <div className={styles['end']}>
      <TextField label={t('Last day')} type="date" max="9999-12-31" value={end.isNever ? '' : end.day} disabled={end.isNever} required={!end.isNever} error={error} onChange={(day) => { onChange({ ...end, day }); }} />
      <label className={styles['check']}><input type="checkbox" checked={end.isNever} onChange={({ target }) => { onChange({ ...end, isNever: target.checked }); }} /><span>{t('It never ends')}</span></label>
    </div>
  );
}
export const passwordHint = (): string => tCount(VIEW_LINK.shortestPassword, 'At least {count} character. Tell it to people in another way than the link.', 'At least {count} characters. Tell it to people in another way than the link.');
export const isPasswordTooShort = (password: string): boolean => password.length < VIEW_LINK.shortestPassword;

type Save = (changes: { expiresAt?: string | null; password?: string | null; despiteRules: boolean }) => Promise<void>;
/** What opens a link wider says again what holds for strangers. `despiteRules` goes along for that reason. */
const WIDER = t('Everybody with the link sees more or longer than now. Rules for certain people, groups or roles don\'t count for them.');

/** Pages of the link that stay closed whatever is saved here: only "Choose pages" says yes to them. */
export function LeftOut({ link }: { link: ViewLinkSummary }) {
  const names = link.pages.flatMap(({ name, isLeftOut }) => (name !== null && isLeftOut ? [name] : []));
  if (names.length === 0) return null;
  const text = tCount(names.length, '{pages} stays left out. Look at it under “Choose pages” and confirm it there.',
    '{pages} stay left out. Look at them under “Choose pages” and confirm them there.', { pages: quotedList(names) });
  return <p className={styles['notice']}>{text}</p>;
}
export function EndDialog({ link, onSave, onClose }: { link: ViewLinkSummary; onSave: Save; onClose: () => void }) {
  const [end, setEnd] = useState<End>({ day: link.expiresAt === null ? suggestedDay() : lastDayOf(link.expiresAt), isNever: link.expiresAt === null });
  const expiresAt = endFrom(end);
  const isWider = expiresAt !== undefined && link.expiresAt !== null && (expiresAt === null || expiresAt > link.expiresAt);
  const { busy, submit, error, errorAt } = useSubmit(async () => { if (expiresAt === undefined) return; if (expiresAt !== link.expiresAt) await onSave({ expiresAt, despiteRules: isWider }); onClose(); });
  return (
    <Dialog title={t('End of “{name}”', { name: link.name })} onClose={onClose} onSubmit={submit}
      actions={<><Button onClick={onClose}>{t('Cancel')}</Button><Button look="main" type="submit" busy={busy} disabled={expiresAt === undefined}>{t('Save')}</Button></>}>
      <EndFields end={end} error={errorAt('expiresAt')} onChange={setEnd} />
      {isWider && <><p className={styles['notice']}>{WIDER}</p><LeftOut link={link} /></>}
      <FormError>{error}</FormError>
    </Dialog>
  );
}
export function PasswordDialog({ link, onSave, onClose }: { link: ViewLinkSummary; onSave: Save; onClose: () => void }) {
  const [password, setPassword] = useState('');
  const [isGone, setGone] = useState(false);
  const { busy, submit, error, errorAt } = useSubmit(async () => { await onSave({ password: isGone ? null : password, despiteRules: isGone }); onClose(); });
  return (
    <Dialog title={t('Password of “{name}”', { name: link.name })} onClose={onClose} onSubmit={submit}
      actions={<><Button onClick={onClose}>{t('Cancel')}</Button><Button look="main" type="submit" busy={busy} disabled={!isGone && isPasswordTooShort(password)}>{t('Save')}</Button></>}>
      <p>{link.hasPassword ? t('Whoever has the page open needs the new password within a minute.') : t('From now on the link asks for it, also where the page is open.')}</p>
      <TextField label={t('New password')} autoComplete="off" spellCheck={false} maxLength={200} value={password} disabled={isGone} hint={passwordHint()} error={errorAt('password')} onChange={setPassword} />
      {link.hasPassword && <label className={styles['check']}><input type="checkbox" checked={isGone} onChange={({ target }) => { setGone(target.checked); }} /><span>{t('Take the password away')}</span></label>}
      {isGone && <><p className={styles['notice']}>{WIDER}</p><LeftOut link={link} /></>}
      <FormError>{error}</FormError>
    </Dialog>
  );
}
