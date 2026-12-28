import { useState } from 'react';
import { t } from '@sharetable/shared';
import { WIDEST, NARROWEST } from '../grid/sizes.ts';
import { Button } from '../parts/Button.tsx';
import { Dialog } from '../parts/Dialog.tsx';
import { TextField } from '../parts/TextField.tsx';

/** The width of a column as a number, for those who can't drag its edge. */
export function WidthDialog({ name, width, onSave, onClose }: { name: string; width: number; onSave: (width: number) => void; onClose: () => void }) {
  const [text, setText] = useState(String(width));
  const wanted = Number(text);
  const isFine = /^\d+$/.test(text.trim()) && wanted >= NARROWEST && wanted <= WIDEST;
  return (
    <Dialog title={t('Width of {name}', { name })} onClose={onClose} onSubmit={() => { if (!isFine) return; onClose(); onSave(wanted); }}
      actions={<><Button onClick={onClose}>{t('Cancel')}</Button><Button look="main" type="submit" disabled={!isFine}>{t('Save')}</Button></>}>
      <TextField label={t('Width in pixels')} value={text} onChange={setText} inputMode="numeric" autoComplete="off"
        hint={t('From {least} to {most}', { least: String(NARROWEST), most: String(WIDEST) })} onFocus={(event) => { event.target.select(); }} />
    </Dialog>
  );
}
