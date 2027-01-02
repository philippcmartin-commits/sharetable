import { t } from '@toastable/shared';
import { TextField } from '../parts/TextField.tsx';
import { Check } from '../structure/settings/Setting.tsx';

/** The choice to set up the account right away, beside an address of somebody new. `name` null: no, they make it themselves with the invite. */
export const SetUpNow = ({ name, onChange }: { name: string | null; onChange: (name: string | null) => void }) => (
  <>
    <Check checked={name !== null} onChange={(on) => { onChange(on ? '' : null); }} hint={t('It is there at once, so you can already choose this person in records. They only choose a password with the link.')}>
      {t('Set up the account for them now')}
    </Check>
    {name !== null && <TextField label={t('Name of the person')} autoComplete="off" required value={name} onChange={onChange} />}
  </>
);
