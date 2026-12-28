# overview

The page at `/overview`, or `/overview/wsp…` for one workspace: how much lies in the bases that somebody manages, and what happens there. Everything comes from one route, `readOverview`; who sees which base is decided by the server.

- `Overview.tsx` the page. While the server counts it asks again every second, later every minute.
- `Sums.tsx` everything together, large.
- `Bases.tsx` the table of bases: sorting, opening. Where there is little room, each row is a block.
- `Inside.tsx` one opened base: its tables and the numbers that have no column.
- `DayBars.tsx` changes per day as tiny bars, with the same said as text.
- `People.tsx` who changed something in the last week.
- `WholeServer.tsx` sums of the whole installation, for whoever manages its settings.
- `figures.ts` sorting, adding up and wording, without React. Tests in `packages/web/test/overview`.

What isn't counted yet is `null` and is drawn as "…". A sum is only shown once all of its parts are known.
