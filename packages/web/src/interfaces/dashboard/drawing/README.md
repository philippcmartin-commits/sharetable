# drawing

Numbers and charts of a dashboard, drawn with SVG. `Drawing.tsx` is the way in and the only thing that others use, loaded when a dashboard is opened:

```tsx
<Drawing item={item} answer={answer} table={part.table} timeZone={page.timeZone} onGroup={…} />
```

It gets everything it needs, loads nothing, and fills the room it is given: the element around it needs a height, best 12rem or more for a chart and 6rem for a number, and `--surface` behind it, because gaps between colours have that colour. The title is not drawn here.

- `Drawing.tsx` a number or a chart.
- `NumberDrawing.tsx` one large number and what it is.
- `ChartDrawing.tsx` a chart with what is measured above it, legend, notes, and the button that shows the table instead.
- `Standing.tsx` standing bars, lines and areas. `Lying.tsx` bars that lie, when a name doesn't fit below its bar. `Round.tsx` pie and donut with their list.
- `Axes.module.css` what the first two have in common. `Marks.tsx` the bars and lines themselves. `space.ts` what the three get, and the text of a hint.
- `Plot.tsx` pointing at a chart with mouse, finger and arrow keys. `Hint.tsx` the exact values there.
- `Legend.tsx` which colour is which series. `ValueTable.tsx` the same numbers as a table.
- `useRoom.ts` the size of an element. `letters.ts` how wide a text will be.
- `data/` what an answer of the server says: names, order, colours. `shape/` where that goes in pixels. Both are without React and tested in `packages/web/test/interfaces`.

Rules

- **Nothing is drawn that would be wrong.** Averages, smallest and largest values can't be added up, so they are never stacked, put into a circle or into "Other". Values below zero don't go into a circle. Then `data/chart.ts` takes another shape and says so below the chart.
- **A date without records** is 0 when counting or adding up and a gap for everything else. If the server has put dates together as the rest, nobody knows which, so they are missing. What has no date stands below the chart and in the table.
- **Colours.** Options have the ones people gave them. Others take `--chart-1` to `--chart-8` in this order and keep them while the chart is open. More than eight become "Other". Text never has the colour of data.
- **A new or changed `--chart-…` colour** has to be measured again, in both looks: 3:1 against `--surface`; neighbours, and the first four among each other, at least 8 apart (distance in OKLab × 100) for people who don't see red or green, and at least 15 for everyone else. Now the smallest are 10.8 and 20.8.
- **Screen readers** get the table, always, and one control whose value is the row that the arrow keys have reached. The picture itself is hidden from them.
- Values and names come from people. They are text and never keys of an object.
