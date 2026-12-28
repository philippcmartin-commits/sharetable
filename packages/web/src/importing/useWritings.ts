import { useMemo, useState } from 'react';
import type { Separator, Writing } from '@sharetable/shared';
import { readingsOf } from './columns.ts';
import type { ImportRow } from './columns.ts';

type Sign = ',' | '.';
/** Which part of a date stands first in each column of the file, as far as somebody has to say it. null: the values tell. */
export interface DayOrders { of: (column: number) => boolean | null; choose: (column: number, dayFirst: boolean) => void }
/** What numbers like 52.520 mean in each column. null: the values tell. `decimal` null: nobody has said it yet. */
export interface DecimalSigns { of: (column: number) => { example: string; decimal: Sign | null } | null; choose: (column: number, decimal: Sign) => void }
/** What only a person can say about the columns of a file. */
export interface Asked { orders: DayOrders; signs: DecimalSigns }

/** How the numbers and days of each column are read, with what the person has chosen for days like 01/02/2025 and numbers like 52.520. */
export function useWritings(rows: readonly ImportRow[] | null, width: number, separator: Separator): { writings: Writing[]; asked: Asked; forget: () => void } {
  const [days, setDays] = useState<Readonly<Record<number, boolean>>>({});
  const [decimals, setDecimals] = useState<Readonly<Record<number, Sign>>>({});
  const found = useMemo(() => readingsOf((rows ?? []).map((row) => row.values), rows ? width : 0, separator), [rows, width, separator]);
  const writings = useMemo(() => found.map(({ decimal, dayFirst, isDayUnclear, openNumber }, column): Writing => ({
    // Without an answer the number stays as it is in the file, and nothing is sent.
    decimal: openNumber === null ? decimal : decimals[column] ?? null, dayFirst: (isDayUnclear ? days[column] : undefined) ?? dayFirst,
  })), [found, days, decimals]);
  return {
    writings,
    asked: {
      orders: { of: (column) => (found[column]?.isDayUnclear ? writings[column]?.dayFirst ?? null : null), choose: (column, dayFirst) => { setDays((now) => ({ ...now, [column]: dayFirst })); } },
      signs: {
        of: (column) => { const example = found[column]?.openNumber ?? null; return example === null ? null : { example, decimal: writings[column]?.decimal ?? null }; },
        choose: (column, decimal) => { setDecimals((now) => ({ ...now, [column]: decimal })); },
      },
    },
    forget: () => { setDays({}); setDecimals({}); },
  };
}
