import type { ReactNode } from 'react';
import { ErrorBoundary } from '../shell/ErrorBoundary.tsx';
import { ReportButton } from './ReportButton.tsx';
import styles from './FaultBoundary.module.css';

/** The same as `ErrorBoundary`, with the button for a report below. A class of its own, so the pages for strangers neither show it nor load it. */
export class FaultBoundary extends ErrorBoundary {
  override render(): ReactNode {
    const { error } = this.state;
    return error === null ? this.props.children : <>{super.render()}<div className={styles['offer']}><ReportButton error={error} /></div></>;
  }
}
