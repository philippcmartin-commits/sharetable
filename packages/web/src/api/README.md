# api

The way to the server. Start at `call.ts`.

- `call.ts` one function for every route: `call('createBase', { params: { workspaceId }, body: { name, timeZone } })`. The compiler knows parameters, body and answer from `packages/shared`.
- `uploading.ts` sends a file and tells how far it is. Only `call.ts` uses it, for `onProgress`.
- `door.ts` a page of an interface as the way to its records. `behindPage(…)` is written in place of the ID of the base, and from then on everything that loads, changes, watches or remembers by that ID does it through the page. `call.ts` puts the page into the request. Nobody else takes it apart, so a place that knows nothing of pages can't get past one.
- `linkDoor.ts` the same for somebody who only has a link to an interface (decision 031): a handle in place of the ID of the base, for which `call.ts` asks the routes for strangers. What has none is refused before it is sent. `linkWay.ts` says which route it is, and is only loaded with such an interface. `linkVersions.ts` gives records the numbers that the app compares, in place of the sealed versions that strangers get (decision 034).
- `addresses.ts` method and path of each route, `linkAddresses.ts` those of links without an account. A new route needs a line here, and the compiler says so.
- `ApiError.ts` what is thrown when it fails. Its message can be shown to people.
- `newKey.ts` a key for a request that is sent again when its answer got lost: `call(…, { idempotencyKey })`.
- `newId.ts` an ID for something that is made here and sent along, for example a step.
- `patiently.ts` waits and tries again when there were too many requests, and tells errors that pass from those that don't.

Rules
- Only types come from `ROUTES` and the schemas. If `zod` ends up in the browser, the build check fails. Constants that the browser needs live in files of `shared` without schemas.
- Nobody else calls `fetch`. Password questions and the end of a session are handled here, for all.
