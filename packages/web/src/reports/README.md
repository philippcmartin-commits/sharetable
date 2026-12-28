# reports

"Send an error report" (decision 033). The text is made in `packages/shared/src/reports`; the setup uses the same.

- `ReportButton.tsx` the button beside an error, and the window that it opens. `ReportDialog.tsx` that window, loaded when it is opened: the whole report, a line of one's own, copying, and the link that opens the mail program.
- `FaultBoundary.tsx` a screen with a fault, with that button. Around everything that only signed-in people see.
- `ReportAsked.tsx` the same window for "Report a problem" in the menu at one's name.
- `written.ts` what the window and `unloaded.tsx` have in common: the text, the mail, and asking the browser which Windows it is.
- `unloaded.tsx` the same in short when the app could not be loaded. `main.tsx` loads it only then, and it needs nothing of the app.
- `where.ts` the name of a screen without anything out of its address.

Rules

- Nothing here sends anything. The only way out is a link with `mailto:` that the person clicks, or the clipboard.
- The button is there only if the session names an address (`installed.reportsTo`). So people with only an interface, a form or a link never see it, and an admin can switch it off.
