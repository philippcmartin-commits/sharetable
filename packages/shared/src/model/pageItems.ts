import type { DashboardItem, ItemWithRecords } from './pages.ts';

/** Without schemas, for the browser. */
export const hasRecords = (item: DashboardItem): item is ItemWithRecords => 'source' in item;
