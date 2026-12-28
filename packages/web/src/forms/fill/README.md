# forms/fill

A form while somebody fills it in. The same for all three ways in: people of the base, people of an interface, and strangers with a link (`../open`). Start at `FormFill.tsx`, then `Filling.ts`.

| File | Job |
|---|---|
| `MemberForm.tsx` | A form for people who are signed in: `<MemberForm baseId formId />` with the ID of a view or a page. `isDraft` for a page that is being built, `isTrial` to only look |
| `FormFill.tsx` | Title, intro, questions, button, thanks |
| `Filling.ts` | What was written, what is wrong with it, files, sending once |
| `kept.ts` | A form that was begun is there again when somebody comes back to it in the same tab |
| `way.ts` | `FormWay`: how a form talks to the server |
| `answers.ts` | What is written in a question, and the value it stands for |
| `asking.ts` | Which questions are asked now, and what is wrong with the answers |
| `prefill.ts` | Answers from the address |
| `Question.tsx` | One question with its name, help and problem |
| `QuestionInput.tsx` | The input for each type of field |
| `DayInput.tsx` | Dates and times |
| `FilesInput.tsx` | Files, how far they are, taking them out |

## Rules

- **The page of strangers loads this.** Only `MemberForm.tsx` and `kept.ts` may import from `state/session`, `state/places` or anything that knows the base.
- **What is asked is worked out by `goThrough`** from the shared package, with the code the server uses. Nothing here has rules of its own about conditions.
- **Text stays as it was written** until it is sent. So a number that can't be read yet, half a date or an error of the server never takes anything away.
- **One key for one filled form.** It stays the same for every try, also when the server was away, so an answer is saved once. If it had arrived and was changed since, the server says so, and the person decides whether it becomes a new answer.
- Everything a form says was written by somebody. It is shown as text, the intro and the thanks with the marks of the app.
