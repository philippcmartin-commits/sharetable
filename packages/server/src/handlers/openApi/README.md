# openApi

The route `readOpenApi` answers with an OpenAPI 3.1 file of one base.

- `handlers.ts` the handler; it reads the base exactly like `readBase` does, so a hidden table, field or option appears nowhere.
- `build.ts` the document from a `BaseDescription`: per visible table the six record operations at their real addresses, one record schema per table, `Error` and `Filter` shared.
- `schema.ts` the JSON schemas of values, requests and errors. Only the keywords that the checker in `packages/server/test/openApi` knows.

Rules: nothing here reads the database or decides access; the schemas are built by hand from the shapes in `ROUTES`, because the server package cannot import zod.
