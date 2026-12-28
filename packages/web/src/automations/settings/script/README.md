# script

The settings of the step "Run a script". The window for writing the code is not here.

- `ScriptForm.tsx` puts the parts below each other, and shows the code. `ReadOnly.tsx` the same for people who may not write scripts, or not one with a secret that isn't shared with them.
- `Inputs.tsx` values from the automation, `Secrets.tsx` which secrets of the base, `Outputs.tsx` what later steps can use. `outputKinds.ts` what an output can be.
- `NameInput.tsx` a name that is checked while somebody writes it. `names.ts` what can be a name. `rows.ts` where the focus goes after adding and removing. `Script.module.css` the look.
