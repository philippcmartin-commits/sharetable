# script

The window in which somebody writes the code of a script step, with completion, marked problems, a console and help.

- `OpenScript.tsx` belongs into the settings of the step: the first lines and the button. Only the button loads the rest.
- `ScriptWindow.tsx` the window. On a small screen code, console and help are tabs. `Script.module.css` its look.
- `CodeSession.ts` brings the code into the draft: all of one opening is one "Undo", and changes from elsewhere come back.
- `Console.tsx` what the script writes, with `Console.module.css`. `consoleLines.ts` reads it from the run: levels, the place of an error, how it went.
- `code` what a script means, without the editor and without a page. `editor` the editor itself. `help` the texts and examples.

Rules
- What a script can use stands only in the reference of the script runner (`@sharetable/script-runner/reference`). Nothing else of the runner may be imported here.
- Names are only offered if they exist, and nothing here keeps anybody from saving.
- Where it isn't clear which table something belongs to, all fields are offered and only a name that no table has is a problem.
