import { memo } from 'react';
import { t } from '@sharetable/shared';
import { Icon } from '../parts/Icon.tsx';
import { RichText } from '../parts/RichText.tsx';
import { addressIn, tabOf } from './addresses.ts';
import { textOf } from './format.ts';
import { isCellError, itemsOf } from './look.ts';
import type { Item, Look } from './look.ts';
import type { CellViewProps } from './types.ts';
import styles from './CellView.module.css';

const [CHECKED, NOT_CHECKED] = [t('Checked'), t('Not checked')];
const PICTURES = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'image/avif']);
/** Many entries in one line would only be drawn to be cut off. */
const MOST_IN_LINE = 20;
/** The value of a cell, only to be read. */
export const CellView = memo(function CellView({ value, look, size }: CellViewProps) {
  if (look.as === 'button') return <span className={styles['action']} data-hue={look.color}>{look.label}</span>;
  const all = itemsOf(value);
  const items = size === 'line' ? all.slice(0, MOST_IN_LINE) : all;
  if (items.length === 0) return look.as === 'checkbox' ? <span className={styles['box']} role="img" aria-label={NOT_CHECKED} /> : null;
  const isRow = items.length > 1 || typeof items[0] === 'object';
  const drawn = items.map((item, index) => <One key={typeof item === 'object' && 'id' in item ? `${item.id} ${index}` : index} item={item} look={look} size={size} isLast={index === items.length - 1} />);
  return isRow ? <span className={size === 'line' ? styles['items'] : styles['wrap']}>{drawn}</span> : drawn[0];
});
function One({ item, look, size, isLast }: { item: Item; look: Look; size: CellViewProps['size']; isLast: boolean }) {
  const text = textOf(item, look);
  if (isCellError(item)) return <span className={styles['error']} title={item.message}>{text}</span>;
  if (typeof item === 'object') {
    if ('filename' in item) return PICTURES.has(item.type) ? <img className={styles['picture']} src={item.url} alt={item.filename} title={item.filename} loading="lazy" decoding="async" />
      : <span className={styles['file']} title={item.filename}><Icon name="clip" size={12} /><span>{item.filename}</span></span>;
    if ('color' in item) return <span className={styles['option']} data-hue={item.color}>{text}</span>;
    return look.as === 'user' ? <span className={styles['person']}><i aria-hidden="true">{[...text][0]?.toUpperCase()}</i>{text}</span> : <span className={styles['record']}>{text}</span>;
  }
  switch (look.as) {
    case 'checkbox': return <span className={styles['checked']} role="img" aria-label={CHECKED}><Icon name="check" size={12} /></span>;
    case 'rating': return <span className={styles['stars']} role="img" aria-label={t('{stars} of {most}', { stars: text, most: look.max })}>{Array.from({ length: Math.min(look.max, Math.max(0, Number(item))) }, (_,
      index) => <Icon key={index} name="star" size={14} />)}</span>;
    case 'longText':
      if (look.rich && size === 'full') return <RichText text={text} />;
      return <span className={size === 'line' ? styles['line'] : styles['long']}>{size === 'line' ? (look.rich ? text.slice(0, 400).replace(/[*_~`#>]+/g, '') : text.slice(0, 300)).replace(/\s+/g, ' ') : text}</span>;
    default: {
      const address = addressIn(text, look);
      const after = !isLast && look.as !== 'url' && look.as !== 'email' && look.as !== 'phone' && ',';
      return address ? <><a href={address} target={tabOf(address)} rel="noopener noreferrer" className={styles[size]}>{text}</a>{after}</> : <span className={styles[size]}>{text}{after}</span>;
    }
  }
}
