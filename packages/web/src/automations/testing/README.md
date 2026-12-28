# testing

Trying an automation, or one step, with a record. Tests change real data.

- `TestDialog.tsx` asks for the record and says what is changed; `warned.ts` remembers what somebody has already seen.
- `TestRun.ts` starts the test and follows it to its end.
- `results.ts` the result of each step, also after many rounds of a repeating group, and what a test changes.
- `TestBar.tsx` how it went, above the steps. `ResultView.tsx` the details in the settings, drawn with `readable`.
- `Testing.module.css` the look of all of it.
