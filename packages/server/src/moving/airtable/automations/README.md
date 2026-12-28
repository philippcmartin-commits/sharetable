# automations

Automations of Airtable as drafts of ours, always switched off. Start at `plan.ts`.

| File | Job |
|---|---|
| `mcp.ts` | `AirtableAutomations`: asks the MCP server of Airtable, with two tools that only read |
| `shape.ts` | Finds automations, steps and branches in an answer |
| `plan.ts` | `planAutomation`: one automation, and what is said about it |
| `triggers.ts`, `schedule.ts` | What starts it, and when |
| `steps.ts` | Steps and groups in their order |
| `email.ts` | The step that sends an email |
| `scripts.ts` | What in a script won't work here, with its line |
| `conditions.ts` | Conditions of triggers, of "find records" and of branches |
| `values.ts` | Values from earlier steps, texts and functions |
| `original.ts` | How something was there, without keys and headers |
| `names.ts` | Tables, fields and steps that can be named, and `NoCounterpart` |

- **The form of these answers is written down nowhere.** So several names are tried for the same thing, and what isn't understood is never guessed: the setting stays open, and the original stands in the note of the step and in the report.
- Conditions come whole or not at all. One less could mean more records that are changed or deleted.
- A step that doesn't exist here (chat, web request, AI) is left out and reported. What later steps take from it is open then.
- **An original never has a key in it.** All headers go, and so does what a setting such as "token" holds or what looks random. The kind of the step, its texts and the IDs of tables and fields stay. The report says when something was left out.
- Scripts come as they are. Reading them only finds what is written plainly.
