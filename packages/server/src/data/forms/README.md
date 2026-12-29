# forms

Filling in forms and links to them (decision 017). A form is a view of a table or a page of an interface. Other folders import from `index.ts`. To read, start at `plan.ts`, then `answers.ts`.

| File | Job |
|---|---|
| `index.ts` | What the handlers call |
| `find.ts` | Where a form is kept: `findForm` |
| `copy.ts` | The copy that a link shows, with the types its fields had |
| `plan.ts` | `planOf`: which questions there are for this person or link, what is filled in without asking, what is missing |
| `conditions.ts` | What of the conditions between answers somebody may see |
| `choices.ts` | Which records a link field offers, and searching them |
| `beside.ts` | The one more field that stands beside the name of a record to choose, and who gets it |
| `view.ts` | The form as it is sent to whoever fills it in |
| `answers.ts` | `readAnswers`: what was asked, what is accepted |
| `gate.ts` | Gates for writing one answer or one file, and for nothing else |
| `save.ts` | Creates the record |
| `people.ts` | Filling in for people of the base and of an interface |
| `publishing.ts` | What somebody needs to publish a form |
| `links.ts` | Creating, changing, listing and removing links |
| `linkRows.ts` | Their rows |
| `openLink.ts` | Whether a link is open at this moment, or why not |
| `byLink.ts` | Everything a stranger can do |
| `uploads.ts` | Limits for files by link, for a day and at the same time |

## Rules

- **The server decides what was asked.** `readAnswers` goes through the questions in order, with `goThrough` from the shared package. The browser uses the same function. An answer to a question that wasn't asked is dropped unread. A field that is no question of this plan is refused, always with the same words: hidden, filled in by the builder, or not there at all.
- **Fields without a question are written with the right of the builder**, who needed it when saving the form or publishing the page. So the person who sends it may lack it.
- **Conditions are shortened** before they are sent: parts about fields that nobody is asked are worked out here. Otherwise a condition would tell that a hidden field exists, and its value.
- **Closed is worked out, not remembered.** `openLink.ts` looks at the switch, the end, the number, the form, its page and its fields each time. So a link works again when a form comes back from the trash.
- **One answer for every closed link**, before anything else is looked at, also before the start and the limits: "This form is closed". The one exception is a repeated key of an answer that was saved. Unknown, off, over and full also take the same time to within 0.2 ms; a form that lost a field takes about 0.5 ms longer (measured by hand, not tested). To see that, somebody has to know the secret already.
- **A robot gets the answers of everybody else.** With the trap filled in, or too quick, all checks run and count, then everything is rolled back and the answer is "thank you". The log says that it happened, without what was sent.
- **A link goes on when whoever published it loses the right or the account.** It shows what was right to show at that moment. Whoever has `access.manage` sees all links of a base and can switch them off. Opening one again, or for longer, needs every right that its copy gives.
- **Publishing needs what the form gives**: `form.publishLink`, the right to write each field, and to see all records of the linked tables that it offers.
- Counting, saving and the key are one transaction, so the last allowed answer is taken once.
- A record that a single link on the other side already has is not offered, because choosing it would take it away from another record.
