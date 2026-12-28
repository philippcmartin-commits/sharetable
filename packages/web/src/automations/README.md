# automations

Building automations: the list of a base, one of them from top to bottom, and the settings of what is chosen. What runs them is on the server (`packages/server/src/automation`), what they consist of in `packages/shared/src/automation`.

- `Automations.tsx` the page. It is loaded when somebody opens it.
- `Editor.tsx` the open automation. `editing.ts` what everything inside of it shares: the draft, what is chosen, the results of the last test.
- `list` all automations of the base, and what can be done with a whole one.
- `head` name, what runs and what is only a draft, publishing, what is missing.
- `steps` the middle: what starts it, and the steps.
- `settings` the right side, one form for each trigger and each kind of step.
- `mail` how an email of an automation looks in a test and in the history, and who got it.
- `secrets` what the scripts of the base share: secrets, and addresses in the local network.
- `script` the window in which the code of a script step is written.
- `values` text with values from earlier steps in it, and choosing them.
- `conditions` conditions whose left side can be any value.
- `draft` changing the draft, undo, and saving it by itself.
- `testing` trying it with a record, and the result at each step.
- `history` all runs, and one of them with everything about it. `shownStep.ts` the step with which the editor opens, for whoever comes from there.
- `readable` what a step read and gave, in a form for people. For `testing` and `history`.

Rules
- A draft may have gaps. The server says what is missing, `settings/problemWords.ts` says it in words, and nothing here decides whether something can be published.
- Changes go through `open.change(…)` with pure functions from `draft`, so each of them can be undone.
- No words from the inside on the screen: a "value from the automation", never an expression or a reference.
