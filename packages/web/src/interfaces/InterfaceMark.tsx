import type { InterfaceSummary } from '@sharetable/shared';
import { Icon } from '../parts/Icon.tsx';
import styles from './InterfaceMark.module.css';

/** The picture of an interface, in front of its name. Without one it is the drawing for interfaces. */
export const InterfaceMark = ({ picture }: Pick<InterfaceSummary, 'picture'>) =>
  (picture ? <span className={styles['mark']} data-hue={picture.color}><Icon name={picture.icon} /></span> : <Icon name="screen" />);
