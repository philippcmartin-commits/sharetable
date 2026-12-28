# values

Values from the trigger and earlier steps, on their own or between text.

What is there
- `scope.ts` what a step can use. `shapes.ts` what kind of value something is, and what is inside of it.
- `fitting.ts` what a setting takes. `choices.ts` the list for the picker, what fits first.
- `likely.ts` which record a new step is probably about.
- `changes.ts` "first", "how many", "in capital letters" and the others, in plain words.

As text
- `pieces.ts` between an expression and text with pills, both ways. `pillNames.ts` what stands on a pill, and what is wrong with it.
- `pillDom.ts` the pills inside of the editable field. `carried.ts` copying them from field to field; what comes from the clipboard is checked first.

On the screen
- `ValueField.tsx` text with pills. `OneValue.tsx` exactly one value, for example which record.
- `ValuePicker.tsx` choosing one, `PillMenu.tsx` changing one. `Values.module.css` the look of pills, fields and picker.

Text from people is only ever put into text nodes, never into HTML.
