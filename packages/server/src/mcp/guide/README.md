# guide

What the tool `read_guide` answers: one text per topic, written for an AI. Start at `texts.ts`.

| File | Job |
|---|---|
| `texts.ts` | One function per topic; its name is the name of the topic |
| `examples.ts` | Examples of settings, drafts and a script. A test sends each through the real schema |
| `index.ts` | List of topics, each text put together once |

Lists of functions, operators and options are taken from the code that uses them, never written down twice. A new field type, view, kind of page or step needs an example here; `test/mcp/guide.test.ts` fails without it.
