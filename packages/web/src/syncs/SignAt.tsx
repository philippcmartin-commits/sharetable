import { Icon } from '../parts/Icon.tsx';
import type { Sign } from './signs.ts';

/** Behind a name: the picture, with its words for the pointer and for screen readers. */
export const SignAt = ({ sign }: { sign: Sign | null }) => (sign ? <i role="img" aria-label={sign.words} title={sign.words}><Icon name={sign.icon} size={12} /></i> : null);
