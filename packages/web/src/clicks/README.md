# clicks

The buttons of records, wherever a record is shown.

- `Clicks.ts` what each clicked button is doing: waiting, running, done, failed, already running. It asks the server until the run is over.
- `openClicks.ts` the clicks of this window, and `press`, which the grid uses for the Enter key. `whyNot` says why a button can't be used.
- `opening.ts` a button that opens an address or a page: what it opens for a record, or why nothing. It is a real link, and an address gets a tab of its own.
- `pageButtons.ts` the buttons that a page of an interface has besides those of the table. What each does is known by its field (`pageButtonOf`). They are shown as fields, so grid, cards and record need to know nothing of them.
- `ClickAsked.tsx` the question before a button does something, if its settings want one. Deleting always asks.
- `RecordButton.tsx` the button itself. Lists hear clicks as a whole, so it carries `data-press`, and they leave those alone.

Whoever clicks learns nothing about the automation, not even its name.
