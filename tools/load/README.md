# load

`node tools/load/ten.ts [--seconds 60] [--records 10000]` is not part of the checks: it takes minutes and needs a quiet computer. It builds the program, starts it as it is
installed, and lets ten people work in one base at the same time, while an automation answers new records, a snapshot and a backup are made and a table is exported.

It ends with an error if an edit is lost, a change needs more than a second to reach another screen, a request fails, or one takes too long.

| File | Job |
|---|---|
| `ten.ts` | The command: what is set up, what happens beside the work, the result |
| `person.ts` | One person: what is on their screen, and what they do next |
| `ledger.ts` | Who has sent what, when it arrived at the others, and whether it is there at the end |
