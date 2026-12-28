# API

The app itself uses nothing else. All addresses are in the [list of routes](reference/routes.md). For the tables of one base there are examples in curl, JavaScript and Python on its page "API", and an OpenAPI file from `GET /api/v1/bases/:baseId/openapi.json`.

## Tokens

A person makes a token in their account. It has an end date if they want one, belongs to chosen bases, and only reads unless they allow writing. In a base it can also be limited to some tables, with rights for each: `read`, `create`, `change`, `delete`, `comments`, `files`, `structure`. It can never do more than the person, at the moment of the request. Send it with every request:

```bash
curl http://localhost:4300/api/v1/bases/appXXXX/tables/tblXXXX/records/query \
  -H "Authorization: Bearer YOUR_TOKEN" -H "Content-Type: application/json" \
  -d '{ "filter": { "match": "all", "items": [{ "field": "Status", "operator": "is", "value": "Done" }] }, "pageSize": 100 }'
```

Routes without "token" in the list work only for a signed-in person in the browser. Tokens don't manage people, rights or settings.

With a token for some tables:

- Other tables of the base answer `notFound` and are named nowhere. Link fields to them are empty and can't be changed. Tables that are made later aren't in it.
- Everything that belongs to the base as a whole, such as making tables, automations and interfaces, is refused.
- **Only `create`:** the answer to a new record is `{ "records": [], "added": [{ "id": "rec…", "fields": { … } }], "readAt": … }`, with the fields exactly as you sent them. Nothing else can be read, so keep the ID if you need it.

## Records

- Fields are named by ID or by name. IDs stay when somebody renames a field, so take them in programs that shall last. `namesInAnswer: true` gives names back.
- **Reading:** `POST …/records/query`. If `cursor` in the answer isn't null, there is more: send the same request with it.
- **Writing:** up to 50 records at once, all or none. Only fields that you send are changed; `null` empties one.
- **`convertText: true`** takes text for dates, options and links, for example `"Done"` for an option.
- **`ifRevision`** refuses with `conflict` when somebody changed the same field since you read it.
- **`PUT`** updates by matching fields or creates. Good for data that comes again and again.
- **`Idempotency-Key`** as a header, up to 200 characters: the same request with the same key within 24 hours changes nothing a second time. Use it whenever you repeat after a lost connection.
- Deleting moves to the trash.

## Limits

| | |
|---|---|
| Requests of a token | 600 a minute |
| Records in one answer | 1000, without the permission to export 100 |
| Records an hour without the permission to export | 5000. A setting |
| Records in one write | 50 |

`429` with `Retry-After` in seconds says when to go on. Wait that long and repeat.

## Errors

`{ "error": { "code": "invalidValue", "message": "…", "path": ["records", 3, "fields", "Status"] } }`. The codes with their status are in the [reference](reference/permissions.md). Decide by `code`, never by `message`: the words can change.

**Something the person may not see answers `notFound`**, exactly like something that doesn't exist. So `404` can also mean that a right is missing.

## Being told of changes

There are no webhooks. Inside ShareTable, an automation with a script can call an address when a record changes. From outside, ask again with a filter on a "last modified" field.

## What stays

`/api/v1` doesn't change in a way that breaks programs. New fields in answers can come at any time, so ignore what you don't know.
