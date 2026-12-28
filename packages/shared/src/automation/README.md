# automation

What an automation is. The engine that runs it is `packages/server/src/automation`.

- `definition.ts` a whole automation and the rules for its structure. Start here.
- `draft.ts` the same with gaps, as the editor saves it, and what is still missing.
- `stepNumbers.ts` the number on the card of each step.
- `triggers.ts` when it starts. `steps.ts` what it does. `expressions.ts` where a setting gets its value. `functions.ts` what a value can be put through, without schemas. `startsFrom.ts` whether a run still fits the trigger.
- `outputs.ts` what a step returns to later steps.
- `runs.ts` status, trigger data and default limits. `scriptProtocol.ts` messages between server and script runner. `secretRules.ts` names and lengths of secrets, without schemas. `scriptMessages.ts` checks what a runner sends.

Rule: steps are a tree. A new trigger or step type is one more entry in the union plus one handler in the engine's registry, never an `if` in the engine.
