import { Icon } from '../../parts/Icon.tsx';
import type { StatusWords } from './runWords.ts';
import styles from './Status.module.css';

export const Status = ({ words: { word, icon, tone } }: { words: StatusWords }) => <span className={styles['status']} data-tone={tone}><Icon name={icon} size={14} />{word}</span>;
