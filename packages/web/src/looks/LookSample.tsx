import { pictureAddress, shownLook, t } from '@toastable/shared';
import type { BaseLook, Id, Look } from '@toastable/shared';
import { shadesOf } from '../look/accent.ts';
import type { Mode } from '../look/accent.ts';
import { styleOf } from '../look/style.ts';
import { BaseMark } from './BaseMark.tsx';
import { Banner, Logo } from './LookPictures.tsx';
import styles from './LookSample.module.css';

const MODES: readonly Mode[] = ['light', 'dark'];
const NAMES: Record<Mode, string> = { light: t('How it looks, light'), dark: t('How it looks, dark') };
/** A colour that is too pale or too dark for text gets help. That is said here, because it can surprise. */
function changedFor(accent: string | undefined, modes: readonly Mode[]): string | null {
  const isChanged = (mode: Mode): boolean => { const { accent: filled, text } = shadesOf(accent ?? '#000000', mode); return accent !== undefined && (filled !== accent || text !== accent); };
  const [light, dark] = [modes.includes('light') && isChanged('light'), modes.includes('dark') && isChanged('dark')];
  return light && dark ? t('Text and buttons get a darker tone of this colour in the light, and a lighter one in the dark, so that everybody can read them.')
    : light ? t('Text and buttons get a darker tone of this colour in the light, so that everybody can read them.') : dark ? t('Text and buttons get a lighter tone of this colour in the dark, so that everybody can read them.') : null;
}
/** What comes of a look, in both kinds of light unless it asks for one of them. `kind` base: only the head of the sidebar has it. */
export function LookSample({ look, baseId, name, kind }: { look: Look & Pick<BaseLook, 'icon'>; baseId: Id<'base'>; name: string; kind: 'form' | 'interface' | 'base' }) {
  const modes = look.scheme ? [look.scheme] : MODES;
  const shown = shownLook(look, (id) => pictureAddress(baseId, id));
  const note = changedFor(look.accent, modes);
  return (
    <div className={styles['samples']}>
      <div className={styles['both']}>
        {modes.map((mode) => (
          <div key={mode} role="img" aria-label={NAMES[mode]} className={styles['sample']} data-kind={kind} style={{ ...styleOf(shown, { isBehindCard: kind === 'form' }), color: 'var(--ink)', colorScheme: mode }}>
            {kind === 'base' ? <div className={styles['head']}><BaseMark base={{ id: baseId, look }} /><strong>{name}</strong></div> : (
              <div className={styles['page']}>
                <Banner look={shown} />
                <div className={styles['inside']}>
                  <Logo look={shown} /><strong>{name || t('Title')}</strong><p>{t('Some text')} <u>{t('and a link')}</u></p>
                  <span className={styles['chosen']}>{t('Chosen')}</span><span className={styles['button']}>{t('Send')}</span>
                </div>
              </div>
            )}
          </div>
        ))}
      </div>
      {note && <p role="status">{note}</p>}
    </div>
  );
}
