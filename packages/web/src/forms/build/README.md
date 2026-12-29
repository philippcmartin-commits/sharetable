# forms/build

Building a form. Start at `FormScreen.tsx` (a view of a table) or `FormEditor.tsx` (the editor itself, for a view and for a page).

| File | Job |
|---|---|
| `FormScreen.tsx` | A view of type form: building it, looking at it, filling it in, its links. Whoever may not change it gets the form |
| `FormEditor.tsx` | `<FormEditor base table config onChange />`: the form as it will look, beside it the settings of what is chosen. It saves nothing itself |
| `QuestionCard.tsx` | One question in it, to choose, drag or move with its menu |
| `QuestionSettings.tsx` | Text, help, whether it is asked, needed, when |
| `LinkChoices.tsx` | Which records a question for a link offers, and what stands beside their names |
| `ValueChoice.tsx` | A suggested answer, the value that is always written, or the default value of a field |
| `FormSettings.tsx` | Title, texts, button, look |
| `AddQuestions.tsx` | Fields that aren't in the form, and why some can't be |
| `Settings.module.css` | The look of all settings |
| `questions.ts` | The rules behind it: order, conditions, what a link leaves out |

- A condition only looks at questions before it. So moving or taking out a question that another one depends on is refused with the names of both.
- What was always written is no suggestion: when a question is asked again, its value goes, because those who fill in the form were never meant to see it.
