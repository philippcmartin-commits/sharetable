import { INTERFACE_ICONS, t } from '@toastable/shared';
import type { InterfacePicture } from '@toastable/shared';
import { HUES } from '../../../look/hues.ts';
import { Icon } from '../../../parts/Icon.tsx';
import { Select } from '../../../parts/Select.tsx';
import { Setting } from '../../../structure/settings/Setting.tsx';
import { ICON_NAMES } from '../../iconNames.ts';
import styles from './PictureChoice.module.css';

type Picture = NonNullable<InterfacePicture>;
/** A drawing and its colour, in front of the name of an interface. */
export function PictureChoice({ picture, onChange }: { picture: InterfacePicture; onChange: (picture: InterfacePicture) => void }) {
  const color = picture?.color ?? 'blue';
  return (
    <fieldset className={styles['picture']}>
      <legend>{t('Picture')}</legend>
      <div className={styles['icons']}>
        <label title={t('No picture')}><input type="radio" name="picture" aria-label={t('No picture')} checked={picture === null} onChange={() => { onChange(null); }} /><span><Icon name="cross" /></span></label>
        {INTERFACE_ICONS.map((icon) => (
          <label key={icon} title={ICON_NAMES[icon]}>
            <input type="radio" name="picture" aria-label={ICON_NAMES[icon]} checked={picture?.icon === icon} onChange={() => { onChange({ icon, color }); }} />
            <span data-hue={color}><Icon name={icon} /></span>
          </label>
        ))}
      </div>
      {picture && <Setting label={t('Colour')}><Select<Picture['color']> label={t('Colour')} value={color} options={HUES} onChange={(next) => { onChange({ ...picture, color: next }); }} /></Setting>}
      <p>{t('People from outside see it with the name of the interface, instead of a base or a workspace.')}</p>
    </fieldset>
  );
}
