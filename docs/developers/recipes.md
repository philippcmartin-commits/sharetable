# Recipes

What to touch, in this order, for the usual additions. The compiler and the checks name most places that you forget; the ones they don't name are marked **by hand**. Before you begin: could an extension, a script or an automation do it? Then it needs no change of the source.

For all of them: read the README of the folder, write the test that fails first, keep files small, add a line to `CHANGELOG.md`, and end with `node tools/check-all.ts`.

## A route

1. Request and answer as schemas in the file of the topic in `packages/shared/src/api`, the route in `packages/shared/src/api/routes`, its answer in `packages/shared/src/api/answers.ts`.
2. The guard: which permission, on what. A check that depends on the body goes into `also`, in words. `audit` if somebody will ask later who did it, `confirm` if it would do harm from an unlocked computer.
3. The handler in `packages/server/src/handlers`. No access logic there: it takes a gate and calls the data layer.
4. An example in `packages/server/test/everyRoute` with what each role should get. Write that from decision 002, not from the route.
5. Its address in `packages/web/src/api/addresses.ts`, and words for the audit log in `packages/web/src/admin/auditTexts.ts`.
6. If tokens may use it: a tool or a reason in `packages/server/src/mcp/toolRoutes.ts`.
7. `node tools/build/reference.ts`.

## A type of field

1. `packages/shared/src/model/fields.ts` (options) and `cells.ts` beside it (what is stored), `fieldKinds.ts` (computed? may it have a default value?), `operators.ts` (which conditions).
2. **By hand**, in `packages/server/src/data`: `cells/validate.ts`, `cells/convert.ts` (from and to text), `exports/values.ts`, `structure/convert.ts` (changing another type into it).
3. How it reads as text: `packages/shared/src/matching/cellText.ts`. In the API description: `packages/server/src/handlers/openApi/schema.ts`. In scripts: `packages/script-runner/src/inside/model/fieldTypes.ts`.
4. The app: `packages/web/src/fields` (showing, editor), `packages/web/src/structure/field/typeGroups.ts` and `packages/web/src/structure/settings` (choosing and setting it up), `packages/web/src/filter/conditions.ts`.
5. If other programs have it: `packages/server/src/moving`.
6. Tests: storing, converting there and back, filter, sort, formula, export and import, history, and the same through a page.

## What starts an automation

1. `packages/shared/src/automation/triggers.ts`, and what it hands to the steps in `outputs.ts` beside it.
2. One entry in `packages/server/src/automation/matching/triggers.ts`. No `if` in the matcher.
3. The app: `packages/web/src/automations/draft/newTrigger.ts`, its form in `packages/web/src/automations/settings/triggerForms.tsx`, its words in `packages/web/src/automations/steps/stepWords.ts`.
4. Tests: starts once, also after a crash in the middle; doesn't start on its own changes for ever.

## A step of an automation

1. `packages/shared/src/automation/steps.ts` and `outputs.ts`.
2. One entry in the registry of `packages/server/src/automation/running/steps.ts`. If it writes, its result is saved in the same transaction as the records. If it reaches out of the server, think about what happens when it is repeated.
3. The app: `packages/web/src/automations/draft/newStep.ts`, `packages/web/src/automations/settings/stepForms.tsx`, `packages/web/src/automations/steps/stepWords.ts`.

## A permission

1. `packages/shared/src/access/permissions.ts`. Off for everyone but Owners, if somebody can do harm with it. Names are stored: never rename one without a step of the database.
2. Its words in `packages/web/src/admin/permissionTexts.ts`, a paragraph in decision 002, and in the help about rights.
3. Tests in `packages/server/test/access`, with "somebody can't hand out what they don't have".

## A screen

1. A folder in `packages/web/src` with a README. Its place in `packages/web/src/state/place.ts` and `packages/shared/src/api/appPaths.ts`, a line in `packages/web/src/shell/Shell.tsx`, loaded only when somebody opens it.
2. Look into `packages/web/src/parts` before you build a button, a menu or a dialog. Colours only from `packages/web/src/look/tokens.css`.
3. It works with the keyboard, on a narrow phone, in the dark, and has names for screen readers.
4. A way through it in `tools/browser/flows`, and a topic or a paragraph in `packages/web/src/help/topics`.

## A function for formulas

The file of its topic in `packages/server/src/formula/functions`, a test beside the others in `packages/server/test/formula`, and its line in the help about formulas.

## Something that stores the ID of a field

Views, pages, automations and others name fields by ID. Whoever adds another such place also answers: what happens when the field is deleted, gets another type, is hidden from the reader, or is copied with its base? Decision 022 has the one list that has to know it.
