import { useEffect, useState } from 'react';
import { todayIn } from './days.ts';
import type { Day } from './days.ts';

/** Today where the dates of the view count. A window that stays open over midnight goes on to the next day. */
export function useToday(timeZone: string | null): Day {
  const now = (): Day => todayIn(timeZone ?? undefined);
  const [today, setToday] = useState(now);
  useEffect(() => { const timer = setInterval(() => { setToday(now()); }, 60_000); return () => { clearInterval(timer); }; });
  return today;
}
