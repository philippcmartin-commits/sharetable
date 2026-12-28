import type { InterfaceSummary } from '@sharetable/shared';
import { useOnlyHasInterfacesOf } from '../shell/outside.ts';
import { InterfaceMark } from './InterfaceMark.tsx';
import styles from './InterfaceScreen.module.css';

/** For somebody from outside: what they are looking at, with its picture. While the sidebar is open it stands there. */
export const OutsideHead = ({ inside }: { inside: InterfaceSummary }) =>
  useOnlyHasInterfacesOf(inside.baseId) && <p className={styles['outside']}><InterfaceMark picture={inside.picture} /><strong>{inside.name}</strong></p>;
