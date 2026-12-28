import { useState } from 'react';
import { t } from '@sharetable/shared';
import type { ExtensionDraft, Id } from '@sharetable/shared';
import { call } from '../../../api/call.ts';
import { Button } from '../../../parts/Button.tsx';
import { Dialog } from '../../../parts/Dialog.tsx';
import { FormError } from '../../../parts/FormError.tsx';
import { Failed, Loading } from '../../../parts/Loading.tsx';
import { Labelled } from '../../../parts/TextField.tsx';
import { useLoad } from '../../../parts/useLoad.ts';
import { useSubmit } from '../../../parts/useSubmit.ts';
import { newNeeds, otherNeeds } from '../../choosing/needsWords.ts';
import { fileChanges } from '../files/paths.ts';
import { savedNeeds } from '../files/savedNeeds.ts';
import { FileChangesList } from './FileChangesList.tsx';
import styles from './Dialogs.module.css';

interface PublishProps { params: { workspaceId: Id<'workspace'>; extensionId: Id<'extension'> }; view: ExtensionDraft; onPublish: (note: string) => Promise<void>; onClose: () => void }
/** Says before publishing what the new version asks for: whoever takes it has to decide about that. */
export function Publish({ params, view, onPublish, onClose }: PublishProps) {
  const { newest } = view;
  const [note, setNote] = useState('');
  const before = useLoad(`${view.id} ${newest}`, async () => (newest === null ? null : call('readExtensionVersion', { params: { ...params, version: String(newest) } })));
  const { busy, submit, error } = useSubmit(async () => { await onPublish(note.trim()); onClose(); });
  const [old, now] = [before.data ? savedNeeds(before.data.files) : null, savedNeeds(view.files)];
  const [needs, others] = now ? [newNeeds(old, now), otherNeeds(old, now)] : [[], []];
  return (
    <Dialog size="l" title={newest === null ? t('Publish “{name}”', { name: view.name }) : t('Publish version {version} of “{name}”', { version: String(newest + 1), name: view.name })} onClose={onClose} onSubmit={submit}
      actions={<><Button onClick={onClose}>{t('Cancel')}</Button><Button look="main" type="submit" busy={busy} disabled={before.state !== 'ready'}>{t('Publish')}</Button></>}>
      {before.state === 'failed' ? <Failed error={before.error} onRetry={before.reload} /> : before.state === 'loading' ? <Loading /> : (
        <>
          <section className={styles['part']}>
            <h3>{newest === null ? t('What it asks for') : t('What it asks for in addition')}</h3>
            {needs.length > 0 ? <ul className={styles['needs']}>{needs.map((one) => <li key={one}>{one}</li>)}</ul> : <p>{newest === null ? t('It needs no tables.') : t('Nothing more than the version before.')}</p>}
            {others.length > 0 && <ul>{others.map((one) => <li key={one}>{one}</li>)}</ul>}
          </section>
          {before.data && <section className={styles['part']}><h3>{t('Files')}</h3><FileChangesList changes={fileChanges(before.data.files, view.files)} none={t('The files are the same as in the version before.')} /></section>}
        </>
      )}
      <Labelled label={t('What is new?')} hint={t('For people who use it already and decide whether they take this version.')}>
        {(ids) => <textarea {...ids} className={styles['wish']} rows={3} maxLength={2000} value={note} onChange={({ target }) => { setNote(target.value); }} />}
      </Labelled>
      <p className={styles['soft']}>{newest === null ? t('Whoever builds in a base of this workspace can add it then.')
        : t('Where it is in use, the old version stays until somebody takes this one, except where “Always the newest” is set: there it runs at once.')}
        {' '}{t('A published version never changes. Publish only what you have read, also if an AI wrote it.')}</p>
      <FormError>{error}</FormError>
    </Dialog>
  );
}
