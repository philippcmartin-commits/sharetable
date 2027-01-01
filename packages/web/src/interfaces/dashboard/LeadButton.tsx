import type { MouseEvent } from 'react';
import { safeAddress, t } from '@toastable/shared';
import type { DashboardItem } from '@toastable/shared';
import { linkTo } from '../../clicks/opening.ts';
import look from '../../clicks/RecordButton.module.css';
import { Icon } from '../../parts/Icon.tsx';
import { usePageWay } from '../way.ts';
import styles from './ItemView.module.css';

const isPlain = (event: MouseEvent): boolean => !(event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.button !== 0);
/** A button on a dashboard that leads to a page of this interface or out of it. A real link, so it can be opened in another tab. */
export function LeadButton({ item: { title, color = 'green', pageId, address } }: { item: Extract<DashboardItem, { kind: 'button' }> }) {
  const { openPage, addressOf } = usePageWay();
  const label = <span>{title.trim() || t('Button')}</span>;
  const common = { 'data-hue': color, className: `${look['button']} ${styles['lead']}` };
  if (pageId) return <a {...common} href={addressOf(pageId)} onClick={(event) => { if (isPlain(event)) { event.preventDefault(); openPage(pageId); } }}>{label}</a>;
  const href = safeAddress(address);
  return href === null ? <button type="button" {...common} aria-disabled title={t('Nobody has chosen yet what this button opens.')}>{label}</button> : <a {...common} {...linkTo(href)} title={href}>{label}<Icon name="leave" size={14} /></a>;
}
