import { useId, useState } from 'react';
import { pictureAddress, t } from '@toastable/shared';
import type { Id } from '@toastable/shared';
import { messageOf } from '../api/ApiError.ts';
import { call } from '../api/call.ts';
import { Button } from '../parts/Button.tsx';
import { Icon } from '../parts/Icon.tsx';
import { holdPage } from '../state/leaving.ts';
import { shrink } from './shrink.ts';
import styles from './LookEditor.module.css';

/** What gets a look. */
export type LookPlace = Id<'base'> | Id<'interface'> | Id<'table'>;
interface Props {
  what: 'logo' | 'banner'; label: string; hint: string; baseId: Id<'base'>; /** What gets the look: the server asks for the right to change it. */ place: LookPlace;
  picture: Id<'picture'> | undefined; onChange: (picture: Id<'picture'> | undefined) => void;
}
/** One picture. It is on the server as soon as it was chosen, and goes away again after a day if no look is saved with it. */
export function PictureField({ what, label, hint, baseId, place, picture, onChange }: Props) {
  const id = useId();
  const [state, setState] = useState<'still' | 'busy' | { problem: string }>('still');
  const isBusy = state === 'busy';
  const bring = async (file: File | undefined): Promise<void> => {
    if (!file || isBusy) return;
    setState('busy');
    const release = holdPage();
    try {
      const small = await shrink(file, what);
      const body = new FormData();
      body.append('file', small, small.name);
      onChange((await call('uploadPicture', { params: { baseId }, query: { place }, body })).id);
      setState('still');
    } catch (error) { setState({ problem: messageOf(error) }); } finally { release(); }
  };
  return (
    <div className={styles['picture']} role="group" aria-labelledby={`${id}-name`}>
      <span id={`${id}-name`} className={styles['name']}>{label}</span>
      {picture && <img src={pictureAddress(baseId, picture)} alt="" data-what={what} />}
      <div className={styles['buttons']}>
        <label htmlFor={id} className={styles['file']} aria-disabled={isBusy || undefined}><Icon name="upload" /> {isBusy ? t('Uploading…') : picture ? t('Another picture') : t('Choose a picture')}
          <input id={id} type="file" accept="image/png,image/jpeg,image/webp,image/gif" disabled={isBusy} aria-describedby={`${id}-more`}
            aria-label={picture ? t('{name}: another picture', { name: label }) : t('{name}: choose a picture', { name: label })}
            onChange={({ target }) => { void bring(target.files?.[0]); target.value = ''; }} /></label>
        {picture && <Button look="quiet" icon="cross" aria-label={t('Take out: {name}', { name: label })} onClick={() => { setState('still'); onChange(undefined); }}>{t('Take out')}</Button>}
      </div>
      <p id={`${id}-more`}>{hint}</p>
      {typeof state === 'object' && <p role="alert" className={styles['bad']}>{state.problem}</p>}
    </div>
  );
}
