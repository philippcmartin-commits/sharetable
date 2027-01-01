# draft

- `OpenPageDraft.ts` the page that is open, on top of `../../../drafts/OpenDraft.ts`. `edit` is the only way to change it.
- `used.ts` which fields a page uses for what, and `settled`: the list of fields with all of them in it. Also how to reach one item of a dashboard (`partAt`, `withPart`).
- `again.ts` where an item of a dashboard stands now that stood somewhere when an action began. Items have no ID, so it follows the changes one by one.
- `addressFields.ts` which fields the formula of a button reads while somebody writes it, for `used.ts`. The server decides in the end.
- `shownPage.ts` which version is drawn. Texts and sizes at once, everything that asks for other records when it is saved.
- `places.ts` to which group of settings a problem belongs, and how it is called.
- `formTopic.ts` which changes of a form are taken back together.
