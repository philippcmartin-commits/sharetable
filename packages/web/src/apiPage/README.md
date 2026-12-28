# apiPage

The API screen of a base, at `/<baseId>/api`: how to read and change the base from outside.

- `ApiPage.tsx` the screen: token and address, the OpenAPI download, the table picker, the fields of the chosen table, the examples with a language that stays chosen.
- `asToken.ts` the same tables as one of the own tokens finds them.
- `fields.ts` one row per field: name, ID, type, whether the person can write it, what a value looks like; and the example values that fit each type and its options.
- `examples.ts` the examples (list with a filter, read one, create, update, update or create, delete) as bodies, and their code in curl, JavaScript and Python.
- `escape.ts` names with quotes, backslashes, line breaks and `$` as JSON, as one POSIX shell word and as a Python literal.

The flow `tools/browser/flows/api.ts` copies the examples and runs them.

Rules: everything is text; no request is sent from this screen. The token in every example is `YOUR_TOKEN`. Fields of types that need IDs of things that exist (links, files, people) are left out of the write examples.
