# clicks

The buttons of records, wherever a record is shown.

- `Clicks.ts` what each clicked button is doing: waiting, running, done, failed, already running. It asks the server until the run is over.
- `openClicks.ts` the clicks of this window, and `press`, which the grid uses for the Enter key. `whyNot` says why a button can't be used.
- `pageButtons.ts` the buttons that a page of an interface has besides those of the table. They are shown as fields, so grid, cards and record need to know nothing of them.
- `RecordButton.tsx` the button itself. Lists hear clicks as a whole, so it carries `data-press`, and they leave those alone.

Whoever clicks learns nothing about the automation, not even its name.
