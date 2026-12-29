import type { ShownLook } from '@toastable/shared';
import styles from './LookPictures.module.css';

/** The wide picture on top. Decoration: whatever has to be read stands below it as text. */
export const Banner = ({ look }: { look: Pick<ShownLook, 'banner'> | null | undefined }) => (look?.banner ? <img src={look.banner} alt="" className={styles['banner']} /> : null);
export const Logo = ({ look }: { look: Pick<ShownLook, 'logo' | 'logoPlace'> | null | undefined }) => (look?.logo ? <img src={look.logo} alt="" className={styles['logo']} data-place={look.logoPlace} /> : null);
