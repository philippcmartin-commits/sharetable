import type { ReactNode } from 'react';
import { t } from '@sharetable/shared';
import { messageOf } from '../api/ApiError.ts';
import { Button } from './Button.tsx';
import styles from './Loading.module.css';

/** In place of something that isn't there yet. It shows up only after a moment, so quick answers don't flicker. */
export const Loading = ({ what = t('Loading') }: { what?: string }) => <p role="status" className={styles['loading']}>{what}…</p>;
export const Failed = ({ error, onRetry }: { error: unknown; onRetry?: () => void }) => (
  <div role="alert" className={styles['failed']}><p>{messageOf(error)}</p>{onRetry && <Button onClick={onRetry}>{t('Try again')}</Button>}</div>
);
/** Nothing there yet: what this place is for and how to begin. */
export const Empty = ({ title, children }: { title: string; children?: ReactNode }) => <div className={styles['empty']}><h2>{title}</h2>{children}</div>;
