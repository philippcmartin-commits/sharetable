import { Component } from 'react';
import type { ReactNode } from 'react';
import { t } from '@sharetable/shared';
import { Failed } from '../parts/Loading.tsx';

/** A fault in one screen doesn't take the sidebar with it. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { error: unknown }> {
  override state = { error: null as unknown };
  static getDerivedStateFromError(error: unknown): { error: unknown } { return { error }; }
  override render(): ReactNode {
    return this.state.error === null ? this.props.children : <Failed error={new Error(t('This screen has a fault. Your data is not affected.'))} onRetry={() => { this.setState({ error: null }); }} />;
  }
}
