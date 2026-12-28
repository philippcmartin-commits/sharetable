import { useState } from 'react';
import type { ReactNode } from 'react';
import { t } from '@sharetable/shared';
import { FormError } from './FormError.tsx';
import { Button } from './Button.tsx';
import { Dialog } from './Dialog.tsx';
import { TextField } from './TextField.tsx';
import { useSubmit } from './useSubmit.ts';

/** Asks for a name, for something new or something renamed. It stays open when saving fails. */
export function NameDialog({ title, name: old = '', label = t('Name'), button, children, onSave, onClose }: {
  title: string; name?: string; label?: string; button?: string; children?: ReactNode; onSave: (name: string) => Promise<unknown>; onClose: () => void;
}) {
  const [name, setName] = useState(old);
  const { busy, submit, error } = useSubmit(async () => { if (name.trim() && name !== old) await onSave(name.trim()); onClose(); });
  return (
    <Dialog title={title} onClose={onClose} onSubmit={submit} actions={<><Button onClick={onClose}>{t('Cancel')}</Button><Button look="main" type="submit" busy={busy} disabled={!name.trim()}>
      {button ?? (old ? t('Save') : t('Create'))}</Button></>}>
      <TextField label={label} value={name} onChange={setName} required autoFocus maxLength={255} autoComplete="off" onFocus={(event) => { event.target.select(); }} />
      {children}
      <FormError>{error}</FormError>
    </Dialog>
  );
}
