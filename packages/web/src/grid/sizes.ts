import type { GridConfig } from './columns.ts';

/** In pixels, the same as in Grid.module.css. */
export const HEAD = 34;
export const FOOT = 32;
/** The column with the number of the record. */ export const NUMBER = 68;
export const GROUP = 36;
export const ROWS: Readonly<Record<GridConfig['rowHeight'], number>> = { short: 32, medium: 56, tall: 88, extraTall: 128 };
/** How wide a column can be. */ export const NARROWEST = 60;
export const WIDEST = 2000;
