import { useId } from 'react';
import type { ReactNode } from 'react';
import { INTERFACE_ICONS, t } from '@toastable/shared';
import type { BaseLook, Id, Look } from '@toastable/shared';
import { styleOf } from '../look/style.ts';
import { Button } from '../parts/Button.tsx';
import { Icon } from '../parts/Icon.tsx';
import { ICON_NAMES } from '../interfaces/iconNames.ts';
import { ColourChoice } from './ColourChoice.tsx';
import { PictureField } from './PictureField.tsx';
import type { LookPlace } from './PictureField.tsx';
import { READY } from './ready.ts';
import styles from './LookEditor.module.css';

/** Everything that one of the three can say. */
type AnyLook = Look & Pick<BaseLook, 'icon'>;
interface Props {
  kind: 'form' | 'interface' | 'base'; baseId: Id<'base'>; /** What gets the look, for the rights of its pictures. */ place: LookPlace;
  look: AnyLook; onChange: (look: AnyLook) => void; /** The look of the base, to take over. */ ofBase?: BaseLook | undefined;
}
/** What the colour stands at before somebody chooses one. */
const FIRST = { accent: '#17614a', background: '#e8efe9' } as const;

export function LookEditor({ kind, baseId, place, look, onChange, ofBase }: Props) {
  const set = (changes: { [Key in keyof AnyLook]?: AnyLook[Key] | undefined }): void => {
    onChange(Object.fromEntries(Object.entries({ ...look, ...changes }).filter(([, value]) => value !== undefined)));
  };
  const isBase = kind === 'base';
  const background = look.background ?? 'plain';
  const hasOwn = background !== 'plain' && background !== 'soft';
  const picture = (what: 'logo' | 'banner', label: string, hint: string) => <PictureField {...{ what, label, hint, baseId, place }} picture={look[what]} onChange={(id) => { set({ [what]: id }); }} />;
  return (
    <div className={styles['editor']}>
      {!isBase && (
        <div role="group" aria-label={t('Ready looks')} className={styles['ready']}>
          {READY.map(({ id, name, look: ready }) => (
            <button key={id} type="button" style={styleOf(ready)} onClick={() => { set({ background: undefined, corners: undefined, scheme: undefined, ...ready }); }}><i aria-hidden="true" />{name}</button>
          ))}
        </div>
      )}
      <div className={styles['buttons']}>
        {ofBase && (ofBase.accent || ofBase.logo) && (
          <Button icon="copy" onClick={() => { set({ ...(ofBase.accent ? { accent: ofBase.accent } : {}), ...(ofBase.logo ? { logo: ofBase.logo } : {}) }); }}>{t('Take over the look of the base')}</Button>
        )}
        {Object.keys(look).length > 0 && <Button look="quiet" icon="undo" onClick={() => { onChange({}); }}>{t('Without a look of its own')}</Button>}
      </div>
      <div className={styles['one']}><span className={styles['name']}>{t('Colour')}</span>
        <ColourChoice label={t('Colour')} value={look.accent ?? FIRST.accent} onChange={(accent) => { set({ accent }); }}>
          {look.accent ? <Button look="quiet" onClick={() => { set({ accent: undefined }); }}>{t('None')}</Button> : <span className={styles['none']}>{t('No colour yet')}</span>}
        </ColourChoice>
      </div>
      {isBase && <Icons look={look} onChange={(icon) => { set({ icon }); }} />}
      {picture('logo', t('Logo'), isBase ? t('Stands in front of the name of the base, instead of the drawing.') : t('PNG, JPEG, WebP or GIF. It is made smaller by itself.'))}
      {!isBase && picture('banner', t('Picture on top'), t('Wide pictures fit best. The middle of it is always seen.'))}
      {kind === 'form' && look.logo && (
        <Choice label={t('Place of the logo')} value={look.logoPlace ?? 'left'} options={[['left', t('Left')], ['middle', t('In the middle')]]}
          onChange={(logoPlace) => { set({ logoPlace: logoPlace === 'left' ? undefined : logoPlace }); }} />
      )}
      {!isBase && (
        <>
          <Choice label={t('Background')} value={hasOwn ? 'own' : background} options={[['plain', t('Plain')], ['soft', t('A little of the colour')], ['own', t('Another colour')]]}
            onChange={(next) => { set({ background: next === 'plain' ? undefined : next === 'own' ? FIRST.background : 'soft' }); }}>
            {hasOwn && <ColourChoice label={t('Background')} value={background} onChange={(own) => { set({ background: own }); }} />}
          </Choice>
          <Choice label={t('Corners')} value={look.corners ?? 'slight'} options={[['square', t('Square')], ['slight', t('A little round')], ['round', t('Round')]]} onChange={(corners) => { set({ corners }); }} />
          <Choice label={t('Light or dark')} value={look.scheme ?? 'device'} options={[['device', t('As the device')], ['light', t('Light')], ['dark', t('Dark')]]}
            onChange={(scheme) => { set({ scheme: scheme === 'device' ? undefined : scheme }); }} />
        </>
      )}
      {kind === 'form' && <Choice label={t('Width')} value={look.width ?? 'medium'} options={[['narrow', t('Narrow')], ['medium', t('Medium')], ['wide', t('Wide')]]}
        onChange={(width) => { set({ width: width === 'medium' ? undefined : width }); }} />}
    </div>
  );
}
/** One of a few, all of them in sight. */
function Choice<T extends string>({ label, value, options, onChange, children }: { label: string; value: T; options: readonly (readonly [T, string])[]; onChange: (value: T) => void; children?: ReactNode }) {
  const name = useId();
  return (
    <fieldset className={styles['choice']}>
      <legend>{label}</legend>
      <div>{options.map(([id, text]) => <label key={id}><input type="radio" name={name} checked={value === id} onChange={() => { onChange(id); }} /><span>{text}</span></label>)}</div>
      {children}
    </fieldset>
  );
}
function Icons({ look, onChange }: { look: AnyLook; onChange: (icon: BaseLook['icon']) => void }) {
  const name = useId();
  return (
    <fieldset className={styles['icons']} style={styleOf({ accent: look.accent })}>
      <legend>{t('Drawing')}</legend>
      <div>{([undefined, ...INTERFACE_ICONS] as const).map((icon) => {
        const label = icon ? ICON_NAMES[icon] : t('No picture');
        return <label key={label} title={label}><input type="radio" name={name} aria-label={label} checked={look.icon === icon} onChange={() => { onChange(icon); }} /><span><Icon name={icon ?? 'cross'} /></span></label>;
      })}</div>
    </fieldset>
  );
}
