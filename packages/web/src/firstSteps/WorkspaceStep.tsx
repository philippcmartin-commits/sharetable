import { useState } from 'react';
import { list, t } from '@sharetable/shared';
import type { WorkspaceSummary } from '@sharetable/shared';
import { call } from '../api/call.ts';
import { Button } from '../parts/Button.tsx';
import { FormError } from '../parts/FormError.tsx';
import { TextField } from '../parts/TextField.tsx';
import { useSubmit } from '../parts/useSubmit.ts';
import { loadWorkspaces } from '../state/places.ts';
import styles from './FirstSteps.module.css';

export function WorkspaceStep({ workspaces }: { workspaces: readonly WorkspaceSummary[] }) {
  const [name, setName] = useState('');
  const { busy, submit, error, errorAt } = useSubmit(async () => {
    if (name.trim() === '') return;
    await call('createWorkspace', { body: { name: name.trim() } });
    setName('');
    await loadWorkspaces();
  });
  const names = workspaces.map((workspace) => workspace.name).filter(Boolean);
  return (
    <>
      <p>{t('A workspace holds bases for one team or topic, and a base holds your tables. You make the bases in it afterwards, or bring one with you from elsewhere.')}</p>
      {names.length > 0 && <p role="status">{t('There already: {names}', { names: list(names) })}</p>}
      <form className={styles['form']} noValidate onSubmit={(event) => { event.preventDefault(); submit(); }}>
        <TextField label={names.length === 0 ? t('Name of the workspace') : t('Another workspace')} value={name} onChange={setName} maxLength={255} autoComplete="off"
          hint={t('For example the name of your team or company.')} error={errorAt('name')} />
        <Button type="submit" look={names.length === 0 ? 'main' : 'plain'} busy={busy} disabled={name.trim() === ''}>{t('Create')}</Button>
        <FormError>{error}</FormError>
      </form>
    </>
  );
}
