import type { ListHead } from '@sharetable/shared';
import type { Followed } from './FollowedRecord.ts';

export interface TableState {
  /** null: not opened yet. Kept while a newer list is opened. */ head: ListHead | null;
  /** Goes up whenever a record or a place has changed. */ version: number;
  /** Goes up with each new list: places have moved. */ opened: number;
  /** Goes up when other records are asked for by filter or search, and once more when they are there. What was ticked before then no longer counts. */ selects: number;
  /** Something changed that can move records. */ isStale: boolean;
  isOpening: boolean; error: unknown; /** `error` is about a newer list: what is on the screen is from before. */ isOutdated: boolean; followed: Followed | null;
}
export const NOT_OPENED: TableState = { head: null, version: 0, opened: 0, selects: 0, isStale: false, isOpening: false, error: null, isOutdated: false, followed: null };
