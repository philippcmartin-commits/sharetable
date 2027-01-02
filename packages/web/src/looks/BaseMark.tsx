import { pictureAddress } from '@toastable/shared';
import type { BaseLook, Id } from '@toastable/shared';
import { styleOf } from '../look/style.ts';
import { Icon } from '../parts/Icon.tsx';
import { useWorkspaces } from '../state/places.ts';
import { ownHues } from './ownHues.ts';
import styles from './BaseMark.module.css';

/** Logo or drawing of a base in its colour, in front of its name. Without a look it is the drawing for tables, in a colour that the others don't have. */
export function BaseMark({ base: { id, look } }: { base: { id: Id<'base'>; look?: BaseLook | undefined } }) {
  const hue = ownHues(useWorkspaces().data).get(id);
  if (look?.logo) return <img src={pictureAddress(id, look.logo)} alt="" className={styles['logo']} />;
  if (!look?.accent && !look?.icon) return <span className={styles['mark']} data-mark="" data-hue={hue}><Icon name="table" /></span>;
  return <span className={styles['mark']} data-mark="" style={styleOf({ accent: look.accent })}><Icon name={look.icon ?? 'table'} /></span>;
}
