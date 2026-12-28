import type { ReactNode } from 'react';
import { Failed, Loading } from '../parts/Loading.tsx';
import { useStore } from '../state/store.ts';
import type { BoardProps } from './useBoard.ts';

/** The list has to be there before a board measures how much of it can be seen. */
export function Ready({ open: { data }, children }: Pick<BoardProps, 'open'> & { children: ReactNode }) {
  const { head, error } = useStore(data.state);
  if (!head) return error ? <Failed error={error} onRetry={() => { void data.reopen(); }} /> : <Loading />;
  return children;
}
