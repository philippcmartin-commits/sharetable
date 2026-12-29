import { pictureAddress } from '@toastable/shared';
import type { BaseLook, Id } from '@toastable/shared';
import { styleOf } from '../look/style.ts';
import { Icon } from '../parts/Icon.tsx';
import styles from './BaseMark.module.css';

/** Logo or drawing of a base in its colour, in front of its name. Without a look it is the drawing for tables. */
export function BaseMark({ base: { id, look } }: { base: { id: Id<'base'>; look?: BaseLook | undefined } }) {
  if (look?.logo) return <img src={pictureAddress(id, look.logo)} alt="" className={styles['logo']} />;
  if (!look?.accent && !look?.icon) return <Icon name="table" />;
  return <span className={styles['mark']} data-mark="" style={styleOf({ accent: look.accent })}><Icon name={look.icon ?? 'table'} /></span>;
}
