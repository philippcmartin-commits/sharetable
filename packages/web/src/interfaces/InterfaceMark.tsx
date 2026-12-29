import { pictureAddress } from '@toastable/shared';
import type { InterfaceSummary } from '@toastable/shared';
import { Icon } from '../parts/Icon.tsx';
import styles from './InterfaceMark.module.css';

/** The logo of an interface, or its drawing, in front of its name. Without both it is the drawing for interfaces. */
export const InterfaceMark = ({ of: { baseId, picture, look } }: { of: Pick<InterfaceSummary, 'baseId' | 'picture' | 'look'> }) => (look?.logo ? <img src={pictureAddress(baseId, look.logo)} alt="" className={styles['logo']} />
  : picture ? <span className={styles['mark']} data-hue={picture.color}><Icon name={picture.icon} /></span> : <Icon name="screen" />);
